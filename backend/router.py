"""
router.py — HTTP Request Handler, REST API Router, and Static Asset Server.

Implements:
- Static file serving from `/public` with safe path canonicalization (no path traversal)
- HTTP Caching headers (`Cache-Control`, `ETag`, `Last-Modified`, `304 Not Modified`)
- Automatic `gzip` response compression for eligible text/JSON payloads
- Standard web security headers (`CSP`, `X-Content-Type-Options`, `X-Frame-Options`, etc.)
- REST API endpoints backed by local SQLite3 storage and server-side TTL cache
"""

from __future__ import annotations

import gzip
import json
import mimetypes
from email.utils import formatdate
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler
from pathlib import Path
from typing import Any, Optional
from urllib.parse import parse_qs, urlparse

from backend.cache import TTLCache, compute_etag
from backend.config import (
    API_CACHE_TTL_SECONDS,
    APP_NAME,
    APP_VERSION,
    GZIP_MIN_BYTES,
    MAX_REQUEST_BODY_BYTES,
    NO_CACHE_FILES,
    PUBLIC_DIR,
    STATIC_CACHE_MAX_AGE,
)
from backend.database import PortfolioDatabase

# Register explicit MIME types to ensure consistent rendering across OSes (especially Windows)
mimetypes.add_type("application/javascript; charset=utf-8", ".js")
mimetypes.add_type("text/css; charset=utf-8", ".css")
mimetypes.add_type("application/manifest+json; charset=utf-8", ".webmanifest")
mimetypes.add_type("application/json; charset=utf-8", ".json")
mimetypes.add_type("image/svg+xml", ".svg")


def build_handler_class(
    db: PortfolioDatabase,
    cache: TTLCache,
    public_dir: Path = PUBLIC_DIR,
) -> type[BaseHTTPRequestHandler]:
    """
    Factory function returning a configured RequestHandler subclass bound
    to specific database and cache instances (enables clean unit testing).
    """

    resolved_public_dir = Path(public_dir).resolve()

    class PortfolioRequestHandler(BaseHTTPRequestHandler):
        """Handles all incoming HTTP GET, POST, HEAD, and OPTIONS requests."""

        server_version = f"PortfolioPythonServer/{APP_VERSION}"

        # -------------------------------------------------------------------
        # Routing Dispatch
        # -------------------------------------------------------------------
        def do_GET(self) -> None:
            self._handle_read(head_only=False)

        def do_HEAD(self) -> None:
            self._handle_read(head_only=True)

        def do_OPTIONS(self) -> None:
            """Support preflight requests cleanly."""
            self.send_response(HTTPStatus.NO_CONTENT)
            self._send_security_headers()
            self.send_header("Allow", "GET, POST, HEAD, OPTIONS")
            self.end_headers()

        def do_POST(self) -> None:
            parsed = urlparse(self.path)
            route = parsed.path.rstrip("/")

            if route == "/api/inquiries":
                self._handle_create_inquiry()
            elif route == "/api/enrollments":
                self._handle_create_enrollment()
            elif route == "/api/cache/clear":
                cleared = cache.clear()
                self._send_json(
                    {
                        "status": "ok",
                        "message": f"Cleared {cleared} server cache entries.",
                        "cleared_count": cleared,
                    },
                    status=HTTPStatus.OK,
                    cache_control="no-store",
                )
            else:
                self._send_json(
                    {"error": "API endpoint not found."},
                    status=HTTPStatus.NOT_FOUND,
                    cache_control="no-store",
                )

        def _handle_read(self, head_only: bool) -> None:
            parsed = urlparse(self.path)
            route = parsed.path

            if route.startswith("/api/"):
                self._handle_api_get(route, parse_qs(parsed.query), head_only)
            else:
                self._serve_static(route, head_only)

        # -------------------------------------------------------------------
        # API GET Endpoints
        # -------------------------------------------------------------------
        def _handle_api_get(
            self,
            route: str,
            query: dict[str, list[str]],
            head_only: bool,
        ) -> None:
            clean_route = route.rstrip("/")

            if clean_route == "/api/health":
                payload = {
                    "status": "healthy",
                    "app": APP_NAME,
                    "version": APP_VERSION,
                    "database": str(db.db_path.name),
                    "cache": cache.stats(),
                }
                self._send_json(
                    payload,
                    status=HTTPStatus.OK,
                    cache_control="no-store",
                    head_only=head_only,
                )
                return

            if clean_route == "/api/cache-stats":
                self._send_json(
                    {"server_cache": cache.stats()},
                    status=HTTPStatus.OK,
                    cache_control="no-store",
                    head_only=head_only,
                )
                return

            if clean_route == "/api/portfolio":
                self._serve_cached_json(
                    cache_key="api:portfolio",
                    loader=db.get_portfolio_data,
                    max_age=API_CACHE_TTL_SECONDS,
                    head_only=head_only,
                )
                return

            if clean_route == "/api/inquiries":
                limit = int(query.get("limit", ["25"])[0])
                self._serve_cached_json(
                    cache_key=f"api:inquiries:{limit}",
                    loader=lambda: {"inquiries": db.list_inquiries(limit=limit)},
                    max_age=60,
                    head_only=head_only,
                )
                return

            if clean_route == "/api/enrollments":
                limit = int(query.get("limit", ["25"])[0])
                self._serve_cached_json(
                    cache_key=f"api:enrollments:{limit}",
                    loader=lambda: {
                        "enrollments": db.list_enrollments(limit=limit)
                    },
                    max_age=60,
                    head_only=head_only,
                )
                return

            self._send_json(
                {"error": "API endpoint not found."},
                status=HTTPStatus.NOT_FOUND,
                cache_control="no-store",
                head_only=head_only,
            )

        def _serve_cached_json(
            self,
            cache_key: str,
            loader: Any,
            max_age: int,
            head_only: bool,
        ) -> None:
            """
            Serve a JSON API payload through the server-side TTL cache with
            ETag conditional validation (`304 Not Modified`).
            """
            entry = cache.get(cache_key)
            cache_status = "HIT"

            if entry is None:
                data = loader()
                raw_bytes = json.dumps(data, ensure_ascii=False).encode("utf-8")
                entry = cache.set(cache_key, raw_bytes, ttl=max_age)
                cache_status = "MISS"

            # Check client `If-None-Match` header for 304 Not Modified response
            client_etag = self.headers.get("If-None-Match", "").strip()
            if client_etag and client_etag == entry.etag:
                self.send_response(HTTPStatus.NOT_MODIFIED)
                self._send_security_headers()
                self.send_header("ETag", entry.etag)
                self.send_header(
                    "Cache-Control",
                    f"public, max-age={max_age}, stale-while-revalidate=60",
                )
                self.send_header("X-Cache", cache_status)
                self.end_headers()
                return

            self._send_bytes(
                payload=entry.value,
                content_type="application/json; charset=utf-8",
                status=HTTPStatus.OK,
                etag=entry.etag,
                cache_control=f"public, max-age={max_age}, stale-while-revalidate=60",
                extra_headers={"X-Cache": cache_status},
                head_only=head_only,
            )

        # -------------------------------------------------------------------
        # API POST Handlers
        # -------------------------------------------------------------------
        def _read_json_body(self) -> Optional[dict[str, Any]]:
            """Safely parse bounded JSON request bodies."""
            try:
                content_length = int(self.headers.get("Content-Length", "0"))
            except ValueError:
                self._send_json(
                    {"error": "Invalid Content-Length header."},
                    status=HTTPStatus.BAD_REQUEST,
                    cache_control="no-store",
                )
                return None

            if content_length <= 0:
                self._send_json(
                    {"error": "Request body cannot be empty."},
                    status=HTTPStatus.BAD_REQUEST,
                    cache_control="no-store",
                )
                return None

            if content_length > MAX_REQUEST_BODY_BYTES:
                self._send_json(
                    {"error": "Request body exceeds maximum allowed size (64 KB)."},
                    status=HTTPStatus.REQUEST_ENTITY_TOO_LARGE,
                    cache_control="no-store",
                )
                return None

            raw_body = self.rfile.read(content_length)
            try:
                parsed = json.loads(raw_body.decode("utf-8"))
                if not isinstance(parsed, dict):
                    raise ValueError("JSON payload must be an object.")
                return parsed
            except (UnicodeDecodeError, json.JSONDecodeError, ValueError) as exc:
                self._send_json(
                    {"error": f"Malformed JSON payload: {exc}"},
                    status=HTTPStatus.BAD_REQUEST,
                    cache_control="no-store",
                )
                return None

        def _handle_create_inquiry(self) -> None:
            body = self._read_json_body()
            if body is None:
                return

            try:
                created = db.create_inquiry(body)
            except ValueError as exc:
                self._send_json(
                    {"error": str(exc)},
                    status=HTTPStatus.BAD_REQUEST,
                    cache_control="no-store",
                )
                return

            # Invalidate affected caches immediately so reads reflect new data
            cache.invalidate("api:portfolio")
            cache.invalidate_prefix("api:inquiries:")

            self._send_json(
                {
                    "status": "created",
                    "message": "Your inquiry has been logged locally and queued for response.",
                    "inquiry": created,
                },
                status=HTTPStatus.CREATED,
                cache_control="no-store",
            )

        def _handle_create_enrollment(self) -> None:
            body = self._read_json_body()
            if body is None:
                return

            try:
                created = db.create_enrollment(body)
            except ValueError as exc:
                self._send_json(
                    {"error": str(exc)},
                    status=HTTPStatus.BAD_REQUEST,
                    cache_control="no-store",
                )
                return

            # Invalidate affected caches immediately
            cache.invalidate("api:portfolio")
            cache.invalidate_prefix("api:enrollments:")

            self._send_json(
                {
                    "status": "created",
                    "message": "Your training enrollment request has been saved locally.",
                    "enrollment": created,
                },
                status=HTTPStatus.CREATED,
                cache_control="no-store",
            )

        # -------------------------------------------------------------------
        # Static File Serving with Security & HTTP Caching
        # -------------------------------------------------------------------
        def _serve_static(self, route: str, head_only: bool) -> None:
            # Map root path to index.html
            relative_path = "index.html" if route in ("", "/") else route.lstrip("/")
            candidate = (resolved_public_dir / relative_path).resolve()

            # Block path traversal outside `public/`
            try:
                candidate.relative_to(resolved_public_dir)
            except ValueError:
                self._send_json(
                    {"error": "Forbidden path."},
                    status=HTTPStatus.FORBIDDEN,
                    cache_control="no-store",
                    head_only=head_only,
                )
                return

            if candidate.is_dir():
                candidate = candidate / "index.html"

            if not candidate.exists() or not candidate.is_file():
                self._send_json(
                    {"error": f"Resource not found: {route}"},
                    status=HTTPStatus.NOT_FOUND,
                    cache_control="no-store",
                    head_only=head_only,
                )
                return

            file_bytes = candidate.read_bytes()
            stat = candidate.stat()
            etag = compute_etag(file_bytes)
            last_modified = formatdate(stat.st_mtime, usegmt=True)

            # Determine Cache-Control policy by filename / extension
            if candidate.name in NO_CACHE_FILES:
                cache_control = "no-cache, no-store, must-revalidate"
            else:
                max_age = STATIC_CACHE_MAX_AGE.get(candidate.suffix.lower(), 3600)
                cache_control = f"public, max-age={max_age}"

            # Support conditional GET with ETag (304 Not Modified)
            client_etag = self.headers.get("If-None-Match", "").strip()
            if client_etag and client_etag == etag:
                self.send_response(HTTPStatus.NOT_MODIFIED)
                self._send_security_headers()
                self.send_header("ETag", etag)
                self.send_header("Last-Modified", last_modified)
                self.send_header("Cache-Control", cache_control)
                self.end_headers()
                return

            content_type, _ = mimetypes.guess_type(str(candidate))
            if not content_type:
                content_type = "application/octet-stream"
            elif content_type.startswith("text/") and "charset" not in content_type:
                content_type = f"{content_type}; charset=utf-8"

            extra_headers = {"Last-Modified": last_modified}
            if candidate.name == "sw.js":
                extra_headers["Service-Worker-Allowed"] = "/"

            self._send_bytes(
                payload=file_bytes,
                content_type=content_type,
                status=HTTPStatus.OK,
                etag=etag,
                cache_control=cache_control,
                extra_headers=extra_headers,
                head_only=head_only,
            )

        # -------------------------------------------------------------------
        # Low-Level Response Helpers
        # -------------------------------------------------------------------
        def _send_security_headers(self) -> None:
            """Attach baseline HTTP security headers to every response."""
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("X-Frame-Options", "SAMEORIGIN")
            self.send_header("Referrer-Policy", "strict-origin-when-cross-origin")
            self.send_header(
                "Content-Security-Policy",
                "default-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; "
                "script-src 'self'; img-src 'self' data:; font-src 'self' https://fonts.gstatic.com; "
                "connect-src 'self'; frame-ancestors 'self';",
            )

        def _send_json(
            self,
            data: dict[str, Any],
            status: HTTPStatus = HTTPStatus.OK,
            cache_control: str = "no-store",
            head_only: bool = False,
        ) -> None:
            payload = json.dumps(data, ensure_ascii=False).encode("utf-8")
            self._send_bytes(
                payload=payload,
                content_type="application/json; charset=utf-8",
                status=status,
                etag=None,
                cache_control=cache_control,
                head_only=head_only,
            )

        def _send_bytes(
            self,
            payload: bytes,
            content_type: str,
            status: HTTPStatus,
            etag: Optional[str],
            cache_control: str,
            extra_headers: Optional[dict[str, str]] = None,
            head_only: bool = False,
        ) -> None:
            # Apply gzip compression for text/JSON responses when client supports it
            accept_encoding = self.headers.get("Accept-Encoding", "")
            compressible = any(
                token in content_type
                for token in ("text/", "application/json", "javascript", "svg+xml")
            )
            use_gzip = (
                "gzip" in accept_encoding.lower()
                and compressible
                and len(payload) >= GZIP_MIN_BYTES
            )

            body = gzip.compress(payload, compresslevel=6) if use_gzip else payload

            self.send_response(status)
            self._send_security_headers()
            self.send_header("Content-Type", content_type)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", cache_control)
            self.send_header("Vary", "Accept-Encoding")
            if etag:
                self.send_header("ETag", etag)
            if use_gzip:
                self.send_header("Content-Encoding", "gzip")
            if extra_headers:
                for header_name, header_val in extra_headers.items():
                    self.send_header(header_name, header_val)
            self.end_headers()

            if not head_only:
                self.wfile.write(body)

        def log_message(self, format_str: str, *args: Any) -> None:
            """Clean, timestamped console logging for operations visibility."""
            print(
                f"[{self.log_date_time_string()}] "
                f"{self.address_string()} - {format_str % args}"
            )

    return PortfolioRequestHandler
