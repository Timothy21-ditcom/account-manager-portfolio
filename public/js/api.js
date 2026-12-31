/**
 * api.js — Cache-Aware REST API Client with Offline Local Persistence Fallback
 *
 * Implements the client side of the multi-layer caching architecture:
 * Layer 1: Browser LocalStorage TTL Cache (instant sub-millisecond reads)
 * Layer 2: Conditional HTTP ETag (`If-None-Match` -> `304 Not Modified`)
 * Layer 3: Python Backend In-Memory TTL Cache -> Local SQLite3 Database
 * Layer 4: Service Worker Offline Cache & LocalStorage Mirror
 */

import {
  API_ENDPOINTS,
  CLIENT_CACHE_TTL_MS,
  STORAGE_KEYS,
} from "./config.js";
import { ClientCache, LocalStore } from "./storage.js";

/**
 * Fetch full portfolio dataset using TTL cache + conditional ETag revalidation.
 * Returns `{ data, source, serverCacheHeader }`.
 */
export async function fetchPortfolioData({ forceRefresh = false } = {}) {
  const cached = ClientCache.get(STORAGE_KEYS.portfolioCache);

  // Serve directly from fresh client cache unless explicitly forced
  if (!forceRefresh && cached && cached.isFresh) {
    return {
      data: cached.data,
      source: "Client TTL Cache (LocalStorage)",
      serverCacheHeader: "LOCAL-HIT",
    };
  }

  const headers = { Accept: "application/json" };
  if (!forceRefresh && cached && cached.etag) {
    headers["If-None-Match"] = cached.etag;
  }

  try {
    const response = await fetch(API_ENDPOINTS.portfolio, {
      method: "GET",
      headers,
      cache: forceRefresh ? "no-cache" : "default",
    });

    // 304 Not Modified: Server confirmed our cached data is still current
    if (response.status === 304 && cached) {
      ClientCache.set(
        STORAGE_KEYS.portfolioCache,
        cached.data,
        CLIENT_CACHE_TTL_MS,
        cached.etag
      );
      return {
        data: cached.data,
        source: "HTTP 304 Revalidated (ETag Match)",
        serverCacheHeader: response.headers.get("X-Cache") || "HIT",
      };
    }

    if (!response.ok) {
      throw new Error(`HTTP ${response.status} loading portfolio data`);
    }

    const data = await response.json();
    const etag = response.headers.get("ETag");
    const xCache = response.headers.get("X-Cache") || "MISS";

    ClientCache.set(
      STORAGE_KEYS.portfolioCache,
      data,
      CLIENT_CACHE_TTL_MS,
      etag
    );

    return {
      data,
      source:
        xCache === "HIT"
          ? "Python Server TTL Cache"
          : "Local SQLite3 Database (Fresh)",
      serverCacheHeader: xCache,
    };
  } catch (error) {
    // Graceful degradation: fall back to stale client cache if offline
    if (cached && cached.data) {
      return {
        data: cached.data,
        source: "Offline Stale Cache Fallback",
        serverCacheHeader: "OFFLINE",
      };
    }
    throw error;
  }
}

/**
 * Submit a client service inquiry to Python SQLite3 backend and mirror locally.
 */
export async function submitInquiry(payload) {
  try {
    const response = await fetch(API_ENDPOINTS.inquiries, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    const result = await response.json();
    if (!response.ok) {
      throw new Error(result.error || "Unable to submit inquiry.");
    }

    // Invalidate client portfolio cache so inquiry counts stay accurate
    ClientCache.invalidate(STORAGE_KEYS.portfolioCache);
    mirrorLocalRecord(STORAGE_KEYS.localInquiries, result.inquiry);
    return { record: result.inquiry, persistedTo: "SQLite3 + LocalStorage" };
  } catch (error) {
    // Distinguish server validation errors from network/offline failures
    if (error instanceof TypeError) {
      const offlineRecord = {
        id: `local-${Date.now()}`,
        ...payload,
        status: "Saved Locally (Offline)",
        created_at: new Date().toISOString(),
      };
      mirrorLocalRecord(STORAGE_KEYS.localInquiries, offlineRecord);
      return { record: offlineRecord, persistedTo: "Browser LocalStorage Only" };
    }
    throw error;
  }
}

/**
 * Submit a training course enrollment to Python SQLite3 backend and mirror locally.
 */
export async function submitEnrollment(payload) {
  try {
    const response = await fetch(API_ENDPOINTS.enrollments, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    const result = await response.json();
    if (!response.ok) {
      throw new Error(result.error || "Unable to submit enrollment.");
    }

    ClientCache.invalidate(STORAGE_KEYS.portfolioCache);
    mirrorLocalRecord(STORAGE_KEYS.localEnrollments, result.enrollment);
    return { record: result.enrollment, persistedTo: "SQLite3 + LocalStorage" };
  } catch (error) {
    if (error instanceof TypeError) {
      const offlineRecord = {
        id: `local-${Date.now()}`,
        ...payload,
        status: "Saved Locally (Offline)",
        created_at: new Date().toISOString(),
      };
      mirrorLocalRecord(STORAGE_KEYS.localEnrollments, offlineRecord);
      return { record: offlineRecord, persistedTo: "Browser LocalStorage Only" };
    }
    throw error;
  }
}

/**
 * Retrieve logged inquiries from SQLite3 API, falling back to LocalStorage mirror.
 */
export async function fetchInquiries() {
  try {
    const response = await fetch(`${API_ENDPOINTS.inquiries}?limit=15`);
    if (!response.ok) throw new Error("Failed to fetch inquiries");
    const json = await response.json();
    return json.inquiries || [];
  } catch {
    return LocalStore.get(STORAGE_KEYS.localInquiries, []);
  }
}

/**
 * Retrieve logged training enrollments from SQLite3 API, falling back to LocalStorage mirror.
 */
export async function fetchEnrollments() {
  try {
    const response = await fetch(`${API_ENDPOINTS.enrollments}?limit=15`);
    if (!response.ok) throw new Error("Failed to fetch enrollments");
    const json = await response.json();
    return json.enrollments || [];
  } catch {
    return LocalStore.get(STORAGE_KEYS.localEnrollments, []);
  }
}

/**
 * Retrieve live server TTL cache metrics for the management diagnostics hub.
 */
export async function fetchCacheStats() {
  const response = await fetch(API_ENDPOINTS.cacheStats, { cache: "no-store" });
  if (!response.ok) throw new Error("Unable to load server cache stats");
  return response.json();
}

/**
 * Clear both client-side caches (LocalStorage + CacheStorage) and server TTL cache.
 */
export async function clearAllCaches() {
  ClientCache.invalidate(STORAGE_KEYS.portfolioCache);

  if ("caches" in window) {
    const cacheNames = await window.caches.keys();
    await Promise.all(cacheNames.map((name) => window.caches.delete(name)));
  }

  try {
    await fetch(API_ENDPOINTS.clearCache, { method: "POST" });
  } catch {
    // Server might be offline; client caches were already cleared
  }
}

/**
 * Helper to prepend a record into a capped LocalStorage list (max 20 items).
 */
function mirrorLocalRecord(storageKey, record) {
  const existing = LocalStore.get(storageKey, []);
  const updated = [record, ...existing].slice(0, 20);
  LocalStore.set(storageKey, updated);
}
