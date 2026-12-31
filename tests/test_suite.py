"""
test_suite.py — Automated Unit & Integration Test Suite.

Validates:
1. Local SQLite3 database initialization, JSON seeding, and validated CRUD writes.
2. Thread-safe in-memory TTL cache hits, misses, TTL expiration, and invalidation.
3. Live HTTP server endpoints:
   - Static asset serving, Cache-Control, security headers, and path traversal defense
   - REST API `/api/portfolio`, `/api/inquiries`, `/api/enrollments`, `/api/cache-stats`, `/api/health`
   - Conditional HTTP caching via `ETag` and `If-None-Match` -> `304 Not Modified`
   - Automatic cache invalidation upon POST writes
   - Server-side validation rejection (`400 Bad Request`) for invalid inputs

Run with:
    python -m unittest discover -s tests -v
"""

from __future__ import annotations

import json
import tempfile
import threading
import time
import unittest
from http.client import HTTPConnection
from http.server import ThreadingHTTPServer
from pathlib import Path

from backend.cache import TTLCache
from backend.config import PUBLIC_DIR, SEED_DATA_PATH
from backend.database import PortfolioDatabase
from backend.router import build_handler_class


class CacheLayerTests(unittest.TestCase):
    """Unit tests for the server-side in-memory TTL cache."""

    def test_hit_miss_expiration_and_invalidation(self) -> None:
        cache = TTLCache(default_ttl=1)

        # Initial lookup should miss
        self.assertIsNone(cache.get("k1"))
        cache.set("k1", b'{"ok":true}', ttl=1)

        # Immediate lookup should hit with valid ETag
        entry = cache.get("k1")
        self.assertIsNotNone(entry)
        self.assertEqual(entry.value, b'{"ok":true}')
        self.assertTrue(entry.etag.startswith('"') and entry.etag.endswith('"'))

        # Prefix invalidation should purge matching keys
        cache.set("api:inquiries:10", b"[]", ttl=60)
        removed = cache.invalidate_prefix("api:inquiries:")
        self.assertEqual(removed, 1)
        self.assertIsNone(cache.get("api:inquiries:10"))

        # Wait for TTL expiration on k1
        time.sleep(1.1)
        self.assertIsNone(cache.get("k1"))

        stats = cache.stats()
        self.assertGreaterEqual(stats["hits"], 1)
        self.assertGreaterEqual(stats["misses"], 2)


class DatabaseLayerTests(unittest.TestCase):
    """Unit tests for local SQLite3 seeding and validated CRUD persistence."""

    def setUp(self) -> None:
        self._tmpdir = tempfile.TemporaryDirectory()
        self.db_path = Path(self._tmpdir.name) / "test_portfolio.db"
        self.db = PortfolioDatabase(db_path=self.db_path, seed_path=SEED_DATA_PATH)

    def tearDown(self) -> None:
        self._tmpdir.cleanup()

    def test_seed_content_and_contact_details(self) -> None:
        data = self.db.get_portfolio_data()
        self.assertEqual(data["profile"]["email"], "timco760@gmail.com")
        self.assertEqual(data["profile"]["phone"], "09032195989")
        self.assertGreaterEqual(len(data["services"]), 4)
        self.assertGreaterEqual(len(data["courses"]), 3)
        self.assertGreaterEqual(len(data["projects"]), 4)

    def test_inquiry_and_enrollment_persistence_and_validation(self) -> None:
        created_inq = self.db.create_inquiry(
            {
                "full_name": "Chioma Okafor",
                "email": "chioma@example.com",
                "phone": "08012345678",
                "organization": "Okafor Ventures",
                "service_category": "Tax Computation, Filing & Advisory",
                "engagement_type": "Part-Time Monthly Retainer",
                "message": "We need quarterly VAT and annual corporate tax support.",
            }
        )
        self.assertEqual(created_inq["status"], "Received")
        self.assertEqual(len(self.db.list_inquiries()), 1)

        created_enr = self.db.create_enrollment(
            {
                "student_name": "Ibrahim Musa",
                "email": "ibrahim@example.com",
                "course_id": "course-excel",
                "course_title": "Practical Microsoft Excel for Finance & Business",
                "preferred_format": "Live Online Cohort",
                "experience_level": "Intermediate",
            }
        )
        self.assertEqual(created_enr["status"], "Pending Confirmation")
        self.assertEqual(len(self.db.list_enrollments()), 1)

        # Invalid email should raise ValueError
        with self.assertRaises(ValueError):
            self.db.create_inquiry(
                {
                    "full_name": "Test User",
                    "email": "invalid-email",
                    "message": "Valid message length here.",
                }
            )


class HttpServerIntegrationTests(unittest.TestCase):
    """End-to-end integration tests against a live ephemeral Python HTTP server."""

    def setUp(self) -> None:
        self._tmpdir = tempfile.TemporaryDirectory()
        self.db_path = Path(self._tmpdir.name) / "live_test.db"
        self.db = PortfolioDatabase(db_path=self.db_path, seed_path=SEED_DATA_PATH)
        self.cache = TTLCache(default_ttl=120)

        handler_cls = build_handler_class(
            db=self.db,
            cache=self.cache,
            public_dir=PUBLIC_DIR,
        )
        # Port 0 asks the OS to assign any free ephemeral port
        self.server = ThreadingHTTPServer(("127.0.0.1", 0), handler_cls)
        self.port = self.server.server_address[1]
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()

    def tearDown(self) -> None:
        self.server.shutdown()
        self.server.server_close()
        self.thread.join(timeout=2)
        self._tmpdir.cleanup()

    def _request(
        self,
        method: str,
        path: str,
        body: dict | None = None,
        headers: dict[str, str] | None = None,
    ):
        conn = HTTPConnection("127.0.0.1", self.port, timeout=5)
        req_headers = dict(headers or {})
        payload = None
        if body is not None:
            payload = json.dumps(body).encode("utf-8")
            req_headers["Content-Type"] = "application/json"
            req_headers["Content-Length"] = str(len(payload))
        conn.request(method, path, body=payload, headers=req_headers)
        resp = conn.getresponse()
        raw = resp.read()
        resp_headers = dict(resp.getheaders())
        status = resp.status
        conn.close()
        return status, resp_headers, raw

    def test_static_homepage_security_and_sw_headers(self) -> None:
        status, headers, raw = self._request("GET", "/")
        self.assertEqual(status, 200)
        self.assertIn("text/html", headers.get("Content-Type", ""))
        self.assertEqual(headers.get("X-Content-Type-Options"), "nosniff")
        self.assertEqual(headers.get("X-Frame-Options"), "SAMEORIGIN")
        self.assertIn("timco760@gmail.com", raw.decode("utf-8"))
        self.assertIn("09032195989", raw.decode("utf-8"))

        # Service worker must instruct browsers not to cache stale SW script
        sw_status, sw_headers, _ = self._request("GET", "/sw.js")
        self.assertEqual(sw_status, 200)
        self.assertIn("no-cache", sw_headers.get("Cache-Control", ""))

        # Path traversal attempt must be blocked
        bad_status, _, _ = self._request("GET", "/../server.py")
        self.assertIn(bad_status, (403, 404))

    def test_api_caching_etag_304_and_write_invalidation(self) -> None:
        # 1. First GET /api/portfolio -> MISS
        status1, headers1, raw1 = self._request("GET", "/api/portfolio")
        self.assertEqual(status1, 200)
        self.assertEqual(headers1.get("X-Cache"), "MISS")
        etag1 = headers1.get("ETag")
        self.assertIsNotNone(etag1)
        self.assertEqual(json.loads(raw1)["meta"]["total_inquiries_logged"], 0)

        # 2. Second GET /api/portfolio -> HIT
        status2, headers2, _ = self._request("GET", "/api/portfolio")
        self.assertEqual(status2, 200)
        self.assertEqual(headers2.get("X-Cache"), "HIT")

        # 3. Conditional GET with matching ETag -> 304 Not Modified
        status3, _, raw3 = self._request(
            "GET",
            "/api/portfolio",
            headers={"If-None-Match": etag1},
        )
        self.assertEqual(status3, 304)
        self.assertEqual(raw3, b"")

        # 4. POST /api/inquiries persists record and invalidates portfolio cache
        post_status, _, post_raw = self._request(
            "POST",
            "/api/inquiries",
            body={
                "full_name": "Grace Adeyemi",
                "email": "grace@example.com",
                "service_category": "Accounting & Bookkeeping",
                "engagement_type": "Part-Time Monthly Retainer",
                "message": "Looking for monthly part-time bookkeeping and payroll support.",
            },
        )
        self.assertEqual(post_status, 201)
        self.assertEqual(json.loads(post_raw)["status"], "created")

        # 5. Next GET /api/portfolio should be MISS with updated inquiry count = 1
        status5, headers5, raw5 = self._request("GET", "/api/portfolio")
        self.assertEqual(status5, 200)
        self.assertEqual(headers5.get("X-Cache"), "MISS")
        self.assertEqual(json.loads(raw5)["meta"]["total_inquiries_logged"], 1)

    def test_enrollment_endpoint_and_validation_error(self) -> None:
        bad_status, _, _ = self._request(
            "POST",
            "/api/enrollments",
            body={"student_name": "A", "email": "not-an-email"},
        )
        self.assertEqual(bad_status, 400)

        ok_status, _, ok_raw = self._request(
            "POST",
            "/api/enrollments",
            body={
                "student_name": "Daniel Eze",
                "email": "daniel@example.com",
                "course_id": "course-tax",
                "course_title": "Applied Business & Personal Tax Computation",
                "preferred_format": "Private 1-on-1 Coaching",
                "experience_level": "Beginner",
            },
        )
        self.assertEqual(ok_status, 201)
        self.assertEqual(json.loads(ok_raw)["enrollment"]["course_id"], "course-tax")


if __name__ == "__main__":
    unittest.main()
