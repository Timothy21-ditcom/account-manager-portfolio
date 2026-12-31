/**
 * sw.js — Service Worker for Multi-Layer Offline & Performance Caching
 *
 * Caching Strategies:
 * 1. Static App Shell (HTML, CSS, JS, SVG, Manifest):
 *    Cache-First with background update for instant repeat loads and offline access.
 * 2. Read-Only API Endpoints (/api/portfolio, /api/inquiries, /api/enrollments):
 *    Network-First with Cache Fallback so users get fresh local DB records when
 *    connected and seamless cached content when offline.
 * 3. Write Requests (POST) & Live Diagnostics (/api/cache-stats, /api/health):
 *    Network-Only (never cached by the Service Worker).
 */

const CACHE_VERSION = "timco-portfolio-v2";
const STATIC_CACHE = `${CACHE_VERSION}-static`;
const API_CACHE = `${CACHE_VERSION}-api`;

const APP_SHELL_ASSETS = [
  "/",
  "/index.html",
  "/manifest.json",
  "/favicon.svg",
  "/css/variables.css",
  "/css/base.css",
  "/css/layout.css",
  "/css/components.css",
  "/css/sections.css",
  "/js/config.js",
  "/js/storage.js",
  "/js/api.js",
  "/js/navigation.js",
  "/js/renderer.js",
  "/js/estimator.js",
  "/js/forms.js",
  "/js/app.js",
];

// Install: Pre-cache the core application shell for instant loading & offline support
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) => cache.addAll(APP_SHELL_ASSETS))
      .then(() => self.skipWaiting())
  );
});

// Activate: Clean up outdated cache buckets from older versions
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => !key.startsWith(CACHE_VERSION))
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

// Fetch: Route requests through the appropriate caching strategy
self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // Only manage same-origin GET requests
  if (request.method !== "GET" || url.origin !== self.location.origin) {
    return;
  }

  // Never cache live diagnostics or health probes
  if (
    url.pathname.startsWith("/api/health") ||
    url.pathname.startsWith("/api/cache-stats")
  ) {
    return;
  }

  // API GET routes: Network-First with Cache Fallback
  if (url.pathname.startsWith("/api/")) {
    event.respondWith(networkFirstWithCache(request, API_CACHE));
    return;
  }

  // Static assets: Cache-First with background revalidation
  event.respondWith(staleWhileRevalidate(request, STATIC_CACHE));
});

/**
 * Network-First strategy for dynamic API data: tries fresh server data first,
 * updates API_CACHE on success, and falls back to cached copy if offline.
 */
async function networkFirstWithCache(request, cacheName) {
  const cache = await caches.open(cacheName);
  try {
    const networkResponse = await fetch(request);
    if (networkResponse && networkResponse.ok) {
      cache.put(request, networkResponse.clone());
    }
    return networkResponse;
  } catch (error) {
    const cached = await cache.match(request);
    if (cached) {
      return cached;
    }
    return new Response(
      JSON.stringify({
        error: "Offline and no cached API response available.",
      }),
      {
        status: 503,
        headers: { "Content-Type": "application/json; charset=utf-8" },
      }
    );
  }
}

/**
 * Stale-While-Revalidate strategy for static shell assets:
 * serves cached file immediately while refreshing in the background.
 */
async function staleWhileRevalidate(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cachedResponse = await cache.match(request);

  const networkPromise = fetch(request)
    .then((networkResponse) => {
      if (networkResponse && networkResponse.ok) {
        cache.put(request, networkResponse.clone());
      }
      return networkResponse;
    })
    .catch(() => null);

  return cachedResponse || (await networkPromise);
}
