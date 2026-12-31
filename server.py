"""
server.py — Application Entry Point.

Starts the multi-threaded Python HTTP server serving both the static
HTML/CSS/JS frontend and the REST API backed by local SQLite3 storage
and multi-layer HTTP/TTL caching.

Usage:
    python server.py
    python server.py --host 127.0.0.1 --port 8000
    python server.py --reset-db
"""

from __future__ import annotations

import argparse
from http.server import ThreadingHTTPServer

from backend.cache import TTLCache
from backend.config import (
    API_CACHE_TTL_SECONDS,
    APP_NAME,
    APP_VERSION,
    DATABASE_PATH,
    PUBLIC_DIR,
    SERVER_HOST,
    SERVER_PORT,
)
from backend.database import PortfolioDatabase
from backend.router import build_handler_class


def parse_args() -> argparse.Namespace:
    """Parse optional command-line overrides for host, port, and DB re-seeding."""
    parser = argparse.ArgumentParser(
        description=f"Run {APP_NAME} (v{APP_VERSION})"
    )
    parser.add_argument(
        "--host",
        default=SERVER_HOST,
        help=f"Network interface to bind (default: {SERVER_HOST})",
    )
    parser.add_argument(
        "--port",
        type=int,
        default=SERVER_PORT,
        help=f"TCP port to listen on (default: {SERVER_PORT})",
    )
    parser.add_argument(
        "--reset-db",
        action="store_true",
        help="Re-seed portfolio reference content from data/seed_data.json",
    )
    return parser.parse_args()


def main() -> None:
    """Bootstrap local database, cache layer, and threaded HTTP server."""
    args = parse_args()

    # 1. Initialize local SQLite3 database and seed initial data if needed
    db = PortfolioDatabase(db_path=DATABASE_PATH)
    if args.reset_db:
        db.initialize(force_reseed=True)
        print("[INIT] Re-seeded local SQLite database from data/seed_data.json.")

    # 2. Initialize server-side in-memory TTL cache
    cache = TTLCache(default_ttl=API_CACHE_TTL_SECONDS)

    # 3. Bind request handler and launch multi-threaded HTTP server
    handler_class = build_handler_class(db=db, cache=cache, public_dir=PUBLIC_DIR)
    server = ThreadingHTTPServer((args.host, args.port), handler_class)

    print("=" * 68)
    print(f" {APP_NAME} v{APP_VERSION}")
    print("=" * 68)
    print(f" Local URL     : http://{args.host}:{args.port}/")
    print(f" Health Check  : http://{args.host}:{args.port}/api/health")
    print(f" Local SQLite  : {DATABASE_PATH}")
    print(f" API Cache TTL : {API_CACHE_TTL_SECONDS}s (ETag + 304 + Gzip enabled)")
    print(" Press Ctrl+C to stop the server cleanly.")
    print("=" * 68)

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n[SHUTDOWN] Stopping server gracefully...")
    finally:
        server.server_close()
        print("[SHUTDOWN] Server closed cleanly.")


if __name__ == "__main__":
    main()
