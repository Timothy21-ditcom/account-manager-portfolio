"""
cache.py — Thread-safe in-memory TTL cache and HTTP ETag utilities.

Implements the server-side caching layer:
1. Stores serialized API responses in memory with configurable TTLs.
2. Computes strong/weak-safe SHA-256 ETags for conditional HTTP caching (304 Not Modified).
3. Tracks cache hits, misses, invalidations, and active entries for diagnostics.
4. Supports explicit invalidation when write operations (POST) update local data.
"""

from __future__ import annotations

import hashlib
import threading
import time
from dataclasses import dataclass
from typing import Any, Optional


@dataclass
class CacheEntry:
    """Represents a single cached payload with expiration and validation metadata."""

    value: Any
    etag: str
    created_at: float
    expires_at: float

    @property
    def is_expired(self) -> bool:
        """Return True if the cache entry has passed its TTL."""
        return time.monotonic() >= self.expires_at


def compute_etag(payload: bytes) -> str:
    """
    Generate a deterministic quoted ETag header value from raw response bytes.

    Using SHA-256 truncated to 24 hex characters provides collision resistance
    while keeping HTTP headers compact.
    """
    digest = hashlib.sha256(payload).hexdigest()[:24]
    return f'"{digest}"'


class TTLCache:
    """
    Thread-safe in-memory key-value cache with Time-To-Live (TTL) expiration.

    Designed for multi-threaded Python `ThreadingHTTPServer` request handling.
    """

    def __init__(self, default_ttl: int = 300) -> None:
        self._default_ttl = max(1, int(default_ttl))
        self._store: dict[str, CacheEntry] = {}
        self._lock = threading.RLock()
        # Telemetry counters exposed via /api/cache-stats for management visibility
        self._hits = 0
        self._misses = 0
        self._invalidations = 0
        self._started_at = time.time()

    def get(self, key: str) -> Optional[CacheEntry]:
        """
        Retrieve a non-expired cache entry by key.

        Expired entries are purged lazily on access.
        """
        with self._lock:
            entry = self._store.get(key)
            if entry is None:
                self._misses += 1
                return None

            if entry.is_expired:
                del self._store[key]
                self._misses += 1
                return None

            self._hits += 1
            return entry

    def set(
        self,
        key: str,
        value: bytes,
        ttl: Optional[int] = None,
    ) -> CacheEntry:
        """Store raw bytes in the cache along with a computed ETag."""
        effective_ttl = self._default_ttl if ttl is None else max(1, int(ttl))
        now = time.monotonic()
        entry = CacheEntry(
            value=value,
            etag=compute_etag(value),
            created_at=now,
            expires_at=now + effective_ttl,
        )
        with self._lock:
            self._store[key] = entry
        return entry

    def invalidate(self, key: str) -> bool:
        """Remove a single key from the cache; return True if it existed."""
        with self._lock:
            if key in self._store:
                del self._store[key]
                self._invalidations += 1
                return True
            return False

    def invalidate_prefix(self, prefix: str) -> int:
        """Invalidate all cache entries whose keys start with `prefix`."""
        with self._lock:
            matching_keys = [k for k in self._store if k.startswith(prefix)]
            for key in matching_keys:
                del self._store[key]
            self._invalidations += len(matching_keys)
            return len(matching_keys)

    def clear(self) -> int:
        """Clear all entries from the cache and return the number cleared."""
        with self._lock:
            count = len(self._store)
            self._store.clear()
            self._invalidations += count
            return count

    def stats(self) -> dict[str, Any]:
        """Return live cache performance metrics for health and audit checks."""
        with self._lock:
            # Purge expired entries before reporting active count
            expired_keys = [k for k, v in self._store.items() if v.is_expired]
            for key in expired_keys:
                del self._store[key]

            total_lookups = self._hits + self._misses
            hit_rate = (
                round((self._hits / total_lookups) * 100.0, 2)
                if total_lookups > 0
                else 0.0
            )
            return {
                "active_entries": len(self._store),
                "cached_keys": sorted(self._store.keys()),
                "hits": self._hits,
                "misses": self._misses,
                "hit_rate_percent": hit_rate,
                "invalidations": self._invalidations,
                "default_ttl_seconds": self._default_ttl,
                "uptime_seconds": round(time.time() - self._started_at, 1),
            }
