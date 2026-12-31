"""
database.py — Local SQLite3 data storage layer.

Provides full local persistence for the portfolio website using Python's
built-in `sqlite3` module (zero external database dependencies).

Key responsibilities:
1. Initialize normalized relational tables on startup.
2. Seed static/reference portfolio data from `data/seed_data.json` when empty.
3. Persist dynamic user submissions (client inquiries & training enrollments).
4. Enforce input validation and safe parameterized SQL queries to prevent SQL injection.
"""

from __future__ import annotations

import json
import re
import sqlite3
import threading
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterator, Optional

from backend.config import DATABASE_PATH, SEED_DATA_PATH

# Simple RFC-like email format validation pattern
EMAIL_PATTERN = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


class PortfolioDatabase:
    """Thread-safe local SQLite3 database wrapper."""

    def __init__(
        self,
        db_path: Path = DATABASE_PATH,
        seed_path: Path = SEED_DATA_PATH,
    ) -> None:
        self.db_path = Path(db_path)
        self.seed_path = Path(seed_path)
        self._lock = threading.RLock()

        # Ensure parent directory exists before opening SQLite file
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self.initialize()

    @contextmanager
    def _connect(self) -> Iterator[sqlite3.Connection]:
        """
        Context manager that opens a WAL-enabled SQLite connection,
        commits on success (or rolls back on error), and ALWAYS closes
        the connection cleanly to prevent file handle leaks on Windows/Linux.
        """
        conn = sqlite3.connect(str(self.db_path), timeout=15.0)
        conn.row_factory = sqlite3.Row
        try:
            conn.execute("PRAGMA foreign_keys = ON;")
            conn.execute("PRAGMA journal_mode = WAL;")
            yield conn
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()

    def initialize(self, force_reseed: bool = False) -> None:
        """Create schema tables and populate initial portfolio records if empty."""
        with self._lock, self._connect() as conn:
            conn.executescript(
                """
                -- Stores structured JSON blocks for portfolio reference sections
                -- so management can update seed_data.json cleanly while keeping SQL persistence.
                CREATE TABLE IF NOT EXISTS portfolio_content (
                    section_key TEXT PRIMARY KEY,
                    payload_json TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );

                -- Stores external client service & general inquiries submitted via Contact form.
                CREATE TABLE IF NOT EXISTS inquiries (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    full_name TEXT NOT NULL,
                    email TEXT NOT NULL,
                    phone TEXT,
                    organization TEXT,
                    service_category TEXT NOT NULL,
                    engagement_type TEXT NOT NULL,
                    message TEXT NOT NULL,
                    estimated_scope TEXT,
                    status TEXT NOT NULL DEFAULT 'Received',
                    created_at TEXT NOT NULL
                );

                -- Stores student and corporate training registrations (Excel, Accounting, Tax).
                CREATE TABLE IF NOT EXISTS enrollments (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    student_name TEXT NOT NULL,
                    email TEXT NOT NULL,
                    phone TEXT,
                    course_id TEXT NOT NULL,
                    course_title TEXT NOT NULL,
                    preferred_format TEXT NOT NULL,
                    experience_level TEXT NOT NULL,
                    notes TEXT,
                    status TEXT NOT NULL DEFAULT 'Pending Confirmation',
                    created_at TEXT NOT NULL
                );

                -- Helpful indexes for chronological listing and filtering.
                CREATE INDEX IF NOT EXISTS idx_inquiries_created_at
                    ON inquiries (created_at DESC);
                CREATE INDEX IF NOT EXISTS idx_enrollments_created_at
                    ON enrollments (created_at DESC);
                """
            )

            existing_count = conn.execute(
                "SELECT COUNT(*) AS total FROM portfolio_content"
            ).fetchone()["total"]

            if force_reseed or existing_count == 0:
                self._seed_from_json(conn)

    def _seed_from_json(self, conn: sqlite3.Connection) -> None:
        """Load structured content sections from `data/seed_data.json` into SQLite."""
        if not self.seed_path.exists():
            raise FileNotFoundError(
                f"Seed data file not found at: {self.seed_path}"
            )

        raw_data = json.loads(self.seed_path.read_text(encoding="utf-8"))
        timestamp = datetime.now(timezone.utc).isoformat()

        for section_key, section_value in raw_data.items():
            conn.execute(
                """
                INSERT INTO portfolio_content (section_key, payload_json, updated_at)
                VALUES (?, ?, ?)
                ON CONFLICT(section_key) DO UPDATE SET
                    payload_json = excluded.payload_json,
                    updated_at = excluded.updated_at
                """,
                (section_key, json.dumps(section_value), timestamp),
            )

    # -----------------------------------------------------------------------
    # Read Operations
    # -----------------------------------------------------------------------
    def get_portfolio_data(self) -> dict[str, Any]:
        """Return the complete portfolio content dictionary plus summary counts."""
        with self._lock, self._connect() as conn:
            rows = conn.execute(
                "SELECT section_key, payload_json, updated_at FROM portfolio_content"
            ).fetchall()

            result: dict[str, Any] = {}
            latest_updated: Optional[str] = None
            for row in rows:
                result[row["section_key"]] = json.loads(row["payload_json"])
                if latest_updated is None or row["updated_at"] > latest_updated:
                    latest_updated = row["updated_at"]

            inquiry_count = conn.execute(
                "SELECT COUNT(*) AS c FROM inquiries"
            ).fetchone()["c"]
            enrollment_count = conn.execute(
                "SELECT COUNT(*) AS c FROM enrollments"
            ).fetchone()["c"]

            result["meta"] = {
                "last_updated": latest_updated,
                "storage_engine": "SQLite3 (Local)",
                "total_inquiries_logged": inquiry_count,
                "total_enrollments_logged": enrollment_count,
            }
            return result

    def list_inquiries(self, limit: int = 25) -> list[dict[str, Any]]:
        """Return recent client inquiries ordered newest-first."""
        safe_limit = max(1, min(100, int(limit)))
        with self._lock, self._connect() as conn:
            rows = conn.execute(
                """
                SELECT id, full_name, email, phone, organization,
                       service_category, engagement_type, message,
                       estimated_scope, status, created_at
                FROM inquiries
                ORDER BY id DESC
                LIMIT ?
                """,
                (safe_limit,),
            ).fetchall()
            return [dict(row) for row in rows]

    def list_enrollments(self, limit: int = 25) -> list[dict[str, Any]]:
        """Return recent training enrollments ordered newest-first."""
        safe_limit = max(1, min(100, int(limit)))
        with self._lock, self._connect() as conn:
            rows = conn.execute(
                """
                SELECT id, student_name, email, phone, course_id,
                       course_title, preferred_format, experience_level,
                       notes, status, created_at
                FROM enrollments
                ORDER BY id DESC
                LIMIT ?
                """,
                (safe_limit,),
            ).fetchall()
            return [dict(row) for row in rows]

    # -----------------------------------------------------------------------
    # Write Operations (with strict server-side validation)
    # -----------------------------------------------------------------------
    def create_inquiry(self, data: dict[str, Any]) -> dict[str, Any]:
        """Validate and persist a new client service inquiry locally in SQLite."""
        full_name = str(data.get("full_name", "")).strip()
        email = str(data.get("email", "")).strip()
        phone = str(data.get("phone", "")).strip()
        organization = str(data.get("organization", "")).strip()
        service_category = str(
            data.get("service_category", "General Consultation")
        ).strip()
        engagement_type = str(
            data.get("engagement_type", "Part-Time External Engagement")
        ).strip()
        message = str(data.get("message", "")).strip()
        estimated_scope = str(data.get("estimated_scope", "")).strip()

        # Server-side validation prevents malformed records regardless of frontend checks
        errors: list[str] = []
        if len(full_name) < 2 or len(full_name) > 120:
            errors.append("Full name must be between 2 and 120 characters.")
        if not EMAIL_PATTERN.match(email) or len(email) > 160:
            errors.append("A valid email address is required.")
        if len(message) < 10 or len(message) > 3000:
            errors.append("Message must be between 10 and 3000 characters.")
        if len(phone) > 40:
            errors.append("Phone number is too long.")

        if errors:
            raise ValueError(" ".join(errors))

        created_at = datetime.now(timezone.utc).isoformat()
        with self._lock, self._connect() as conn:
            cursor = conn.execute(
                """
                INSERT INTO inquiries (
                    full_name, email, phone, organization,
                    service_category, engagement_type, message,
                    estimated_scope, status, created_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Received', ?)
                """,
                (
                    full_name,
                    email,
                    phone,
                    organization,
                    service_category,
                    engagement_type,
                    message,
                    estimated_scope,
                    created_at,
                ),
            )
            record_id = cursor.lastrowid
            row = conn.execute(
                "SELECT * FROM inquiries WHERE id = ?", (record_id,)
            ).fetchone()
            return dict(row)

    def create_enrollment(self, data: dict[str, Any]) -> dict[str, Any]:
        """Validate and persist a training enrollment (Excel, Accounting, or Tax)."""
        student_name = str(data.get("student_name", "")).strip()
        email = str(data.get("email", "")).strip()
        phone = str(data.get("phone", "")).strip()
        course_id = str(data.get("course_id", "")).strip()
        course_title = str(data.get("course_title", "")).strip()
        preferred_format = str(
            data.get("preferred_format", "Live Online Cohort")
        ).strip()
        experience_level = str(
            data.get("experience_level", "Beginner")
        ).strip()
        notes = str(data.get("notes", "")).strip()

        errors: list[str] = []
        if len(student_name) < 2 or len(student_name) > 120:
            errors.append("Student name must be between 2 and 120 characters.")
        if not EMAIL_PATTERN.match(email) or len(email) > 160:
            errors.append("A valid email address is required.")
        if not course_id or not course_title:
            errors.append("Please select a valid training course.")
        if len(notes) > 1500:
            errors.append("Additional notes must be 1500 characters or fewer.")

        if errors:
            raise ValueError(" ".join(errors))

        created_at = datetime.now(timezone.utc).isoformat()
        with self._lock, self._connect() as conn:
            cursor = conn.execute(
                """
                INSERT INTO enrollments (
                    student_name, email, phone, course_id,
                    course_title, preferred_format, experience_level,
                    notes, status, created_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Pending Confirmation', ?)
                """,
                (
                    student_name,
                    email,
                    phone,
                    course_id,
                    course_title,
                    preferred_format,
                    experience_level,
                    notes,
                    created_at,
                ),
            )
            record_id = cursor.lastrowid
            row = conn.execute(
                "SELECT * FROM enrollments WHERE id = ?", (record_id,)
            ).fetchone()
            return dict(row)
