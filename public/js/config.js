/**
 * config.js — Frontend Configuration & Local Storage Key Registry
 *
 * Keeps all API paths, cache TTLs, and `localStorage` keys in a single module
 * to prevent key collisions and simplify future maintenance.
 */

export const API_ENDPOINTS = {
  portfolio: "/api/portfolio",
  inquiries: "/api/inquiries",
  enrollments: "/api/enrollments",
  cacheStats: "/api/cache-stats",
  clearCache: "/api/cache/clear",
  health: "/api/health",
};

export const STORAGE_KEYS = {
  theme: "timco_portfolio_theme",
  portfolioCache: "timco_cache_portfolio_v1",
  savedEstimates: "timco_saved_estimates_v1",
  inquiryDraft: "timco_inquiry_draft_v1",
  localInquiries: "timco_local_inquiries_v1",
  localEnrollments: "timco_local_enrollments_v1",
  activeProjectFilter: "timco_project_filter_v1",
};

// Client-side TTL cache duration in milliseconds (5 minutes)
export const CLIENT_CACHE_TTL_MS = 5 * 60 * 1000;
