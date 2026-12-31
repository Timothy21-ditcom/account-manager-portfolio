/**
 * storage.js — Safe Browser LocalStorage & Client-Side TTL Data Cache
 *
 * Wraps `window.localStorage` with:
 * - Graceful error handling (private browsing / quota exceeded)
 * - JSON serialization & schema-safe parsing
 * - Timestamped TTL caching + ETag tracking for client-side API responses
 */

export const LocalStore = {
  /**
   * Read and parse a JSON value from localStorage.
   * Returns `fallback` if missing or corrupted.
   */
  get(key, fallback = null) {
    try {
      const raw = window.localStorage.getItem(key);
      if (raw === null) return fallback;
      return JSON.parse(raw);
    } catch (error) {
      console.warn(`[LocalStore] Failed reading key "${key}":`, error);
      return fallback;
    }
  },

  /**
   * Serialize and save a value to localStorage.
   */
  set(key, value) {
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (error) {
      console.warn(`[LocalStore] Failed writing key "${key}":`, error);
      return false;
    }
  },

  /**
   * Delete a key from localStorage.
   */
  remove(key) {
    try {
      window.localStorage.removeItem(key);
    } catch (error) {
      console.warn(`[LocalStore] Failed removing key "${key}":`, error);
    }
  },
};

/**
 * Client-side TTL cache built on top of LocalStore.
 * Stores `{ data, etag, savedAt, expiresAt }` to accelerate page reloads
 * and provide offline resilience.
 */
export const ClientCache = {
  get(key) {
    const entry = LocalStore.get(key, null);
    if (!entry || typeof entry !== "object") {
      return null;
    }
    const isFresh = Date.now() < entry.expiresAt;
    return {
      data: entry.data,
      etag: entry.etag || null,
      savedAt: entry.savedAt,
      isFresh,
    };
  },

  set(key, data, ttlMs, etag = null) {
    const now = Date.now();
    return LocalStore.set(key, {
      data,
      etag,
      savedAt: now,
      expiresAt: now + ttlMs,
    });
  },

  invalidate(key) {
    LocalStore.remove(key);
  },
};
