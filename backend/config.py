"""
config.py — Centralized application configuration.

All runtime settings (network binding, directory paths, cache TTLs,
and security/CORS defaults) are defined here so operations and management
teams can configure deployments without modifying business logic.
"""

import os
from pathlib import Path

# ---------------------------------------------------------------------------
# Filesystem Paths
# ---------------------------------------------------------------------------
# Project root is the parent directory of the `backend` package.
BASE_DIR = Path(__file__).resolve().parent.parent
PUBLIC_DIR = BASE_DIR / "public"
DATA_DIR = BASE_DIR / "data"
SEED_DATA_PATH = DATA_DIR / "seed_data.json"
DATABASE_PATH = Path(
    os.environ.get("PORTFOLIO_DB_PATH", str(DATA_DIR / "portfolio.db"))
)

# ---------------------------------------------------------------------------
# Server Network Settings
# ---------------------------------------------------------------------------
SERVER_HOST = os.environ.get("PORTFOLIO_HOST", "127.0.0.1")
SERVER_PORT = int(os.environ.get("PORTFOLIO_PORT", "8000"))

# ---------------------------------------------------------------------------
# Caching Settings (in seconds)
# ---------------------------------------------------------------------------
# In-memory TTL for read-heavy API endpoints (e.g., /api/portfolio)
API_CACHE_TTL_SECONDS = int(os.environ.get("PORTFOLIO_API_CACHE_TTL", "300"))

# Browser/HTTP Cache-Control max-age values by resource type
STATIC_CACHE_MAX_AGE = {
    ".html": 60,        # Revalidate HTML frequently for fresh updates
    ".css": 86400,      # 24 hours for stylesheets
    ".js": 86400,       # 24 hours for scripts
    ".json": 300,       # 5 minutes for manifest / JSON files
    ".svg": 604800,     # 7 days for vector graphics
    ".png": 604800,
    ".jpg": 604800,
    ".ico": 604800,
}

# Service Worker must always revalidate so clients receive cache updates quickly
NO_CACHE_FILES = {"sw.js"}

# Minimum payload size (bytes) before applying gzip HTTP compression
GZIP_MIN_BYTES = 1024

# Maximum allowed JSON request body size (bytes) to protect against abuse
MAX_REQUEST_BODY_BYTES = 65536  # 64 KB

# ---------------------------------------------------------------------------
# Application Metadata
# ---------------------------------------------------------------------------
APP_NAME = "Account Manager & Full-Stack Developer Portfolio"
APP_VERSION = "1.0.0"
