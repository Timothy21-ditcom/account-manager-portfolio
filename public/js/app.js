/**
 * app.js — Main Application Bootstrap & Controller Orchestration
 *
 * Coordinates:
 * 1. Accessible multi-level navigation & theme persistence
 * 2. Portfolio hydration via multi-layer Client + Server TTL/ETag cache
 * 3. Interactive modals (Case Study viewer & Training Enrollment dialog)
 * 4. Course & Portfolio filtering with persisted preferences
 * 5. Service Worker registration & Management Cache/Storage Diagnostics Hub
 */

import {
  clearAllCaches,
  fetchCacheStats,
  fetchEnrollments,
  fetchInquiries,
  fetchPortfolioData,
} from "./api.js";
import { STORAGE_KEYS } from "./config.js";
import { initEstimator } from "./estimator.js";
import { initForms } from "./forms.js";
import { initNavigation } from "./navigation.js";
import {
  escapeHtml,
  renderCourses,
  renderCredentials,
  renderLocalRecords,
  renderProfile,
  renderProjects,
  renderServices,
  renderSkills,
  renderTestimonials,
} from "./renderer.js";
import { LocalStore } from "./storage.js";

// In-memory application state for quick interactive filtering and modals
const AppState = {
  portfolio: null,
  activeCourseFilter: "all",
  activeProjectFilter: LocalStore.get(STORAGE_KEYS.activeProjectFilter, "All"),
  activeRecordsTab: "inquiries",
  lastFocusedElement: null,
};

document.addEventListener("DOMContentLoaded", async () => {
  initNavigation();
  initModals();
  initFilterControls();
  initDiagnosticsControls();

  // Set current year in footer
  const yearEl = document.getElementById("footer-year");
  if (yearEl) yearEl.textContent = String(new Date().getFullYear());

  // Initialize Interactive Scope Estimator
  initEstimator({
    onNotify: showToast,
    onAttachToInquiry: attachEstimateToInquiryForm,
  });

  // Initialize Contact & Enrollment Forms
  initForms({
    onNotify: showToast,
    onRecordsChanged: async (tabName) => {
      AppState.activeRecordsTab = tabName;
      syncRecordTabsUI(tabName);
      await loadPortfolio({ forceRefresh: true });
      await refreshDiagnosticsAndRecords();
    },
    onCloseModals: closeAllModals,
  });

  // Register Service Worker for offline/static caching
  registerServiceWorker();

  // Load portfolio data & diagnostics
  await loadPortfolio({ forceRefresh: false });
  await refreshDiagnosticsAndRecords();
});

/**
 * Load portfolio payload through multi-layer caching and render every section.
 */
async function loadPortfolio({ forceRefresh = false } = {}) {
  try {
    const { data, source, serverCacheHeader } = await fetchPortfolioData({
      forceRefresh,
    });
    AppState.portfolio = data;

    renderProfile(data.profile);
    renderCredentials(data.credentials);
    renderSkills(data.skills);
    renderServices(data.services, prefillServiceInquiry);
    renderCourses(data.courses, AppState.activeCourseFilter, openEnrollmentModal);
    renderProjects(data.projects, AppState.activeProjectFilter, openCaseStudyModal);
    renderTestimonials(data.testimonials);

    // Update active project filter button UI
    document.querySelectorAll("[data-project-filter]").forEach((btn) => {
      btn.classList.toggle(
        "active",
        btn.getAttribute("data-project-filter") === AppState.activeProjectFilter
      );
    });

    // Update live cache source indicators
    const heroCacheBadge = document.getElementById("hero-cache-status");
    const diagSource = document.getElementById("diag-data-source");
    const diagStorage = document.getElementById("diag-storage-engine");

    if (heroCacheBadge) {
      heroCacheBadge.textContent = `Cache: ${serverCacheHeader}`;
    }
    if (diagSource) {
      diagSource.textContent = source;
    }
    if (diagStorage && data.meta) {
      diagStorage.textContent = `${data.meta.storage_engine} + LocalStorage`;
    }
  } catch (error) {
    console.error("[App] Failed to load portfolio data:", error);
    showToast(
      "Could not reach the Python backend. Start server.py for full local database features.",
      true
    );
  }
}

/**
 * Refresh live server cache hit/miss stats and recent SQLite/LocalStorage records.
 */
async function refreshDiagnosticsAndRecords() {
  const hitRateEl = document.getElementById("diag-hit-rate");
  const hitsMissesEl = document.getElementById("diag-hits-misses");
  const countsEl = document.getElementById("diag-record-counts");

  const [inquiries, enrollments] = await Promise.all([
    fetchInquiries(),
    fetchEnrollments(),
  ]);

  if (countsEl) {
    countsEl.textContent = `${inquiries.length} Inquiries • ${enrollments.length} Enrollments`;
  }

  renderLocalRecords(
    AppState.activeRecordsTab === "inquiries" ? inquiries : enrollments,
    AppState.activeRecordsTab
  );

  try {
    const statsJson = await fetchCacheStats();
    const stats = statsJson.server_cache;
    if (hitRateEl) hitRateEl.textContent = `${stats.hit_rate_percent}%`;
    if (hitsMissesEl) {
      hitsMissesEl.textContent = `Hits: ${stats.hits} / Misses: ${stats.misses} (TTL ${stats.default_ttl_seconds}s)`;
    }
  } catch {
    if (hitRateEl) hitRateEl.textContent = "Offline";
    if (hitsMissesEl) hitsMissesEl.textContent = "Serving from browser cache";
  }
}

/**
 * Register Service Worker for static Cache-First & API offline resilience.
 */
async function registerServiceWorker() {
  const swStatusEl = document.getElementById("diag-sw-status");

  if (!("serviceWorker" in navigator)) {
    if (swStatusEl) swStatusEl.textContent = "Not Supported";
    return;
  }

  try {
    const registration = await navigator.serviceWorker.register("/sw.js", {
      scope: "/",
    });
    if (swStatusEl) {
      swStatusEl.textContent = registration.active
        ? "Active & Caching"
        : "Registered (Ready)";
    }
  } catch (error) {
    console.warn("[SW] Registration skipped:", error);
    if (swStatusEl) swStatusEl.textContent = "Inactive (Local Mode)";
  }
}

/**
 * Wire filter buttons for Training Courses, Portfolio Projects, and Local Records tabs.
 */
function initFilterControls() {
  // Training track tabs
  document.querySelectorAll("[data-course-filter]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const slug = btn.getAttribute("data-course-filter");
      AppState.activeCourseFilter = slug;
      document.querySelectorAll("[data-course-filter]").forEach((other) => {
        const isSelected = other === btn;
        other.classList.toggle("active", isSelected);
        other.setAttribute("aria-selected", String(isSelected));
      });
      if (AppState.portfolio) {
        renderCourses(AppState.portfolio.courses, slug, openEnrollmentModal);
      }
    });
  });

  // Portfolio category filter pills (persisted locally in localStorage)
  document.querySelectorAll("[data-project-filter]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const category = btn.getAttribute("data-project-filter");
      AppState.activeProjectFilter = category;
      LocalStore.set(STORAGE_KEYS.activeProjectFilter, category);
      document.querySelectorAll("[data-project-filter]").forEach((other) => {
        other.classList.toggle("active", other === btn);
      });
      if (AppState.portfolio) {
        renderProjects(AppState.portfolio.projects, category, openCaseStudyModal);
      }
    });
  });

  // Local Diagnostics Records tabs
  document.querySelectorAll("[data-records-tab]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const tab = btn.getAttribute("data-records-tab");
      AppState.activeRecordsTab = tab;
      syncRecordTabsUI(tab);
      await refreshDiagnosticsAndRecords();
    });
  });
}

function syncRecordTabsUI(activeTab) {
  document.querySelectorAll("[data-records-tab]").forEach((btn) => {
    const isActive = btn.getAttribute("data-records-tab") === activeTab;
    btn.classList.toggle("active", isActive);
    btn.setAttribute("aria-selected", String(isActive));
  });
}

/**
 * Wire Management Cache & Diagnostics Hub buttons.
 */
function initDiagnosticsControls() {
  const refreshBtn = document.getElementById("refresh-diagnostics-btn");
  const clearBtn = document.getElementById("clear-all-cache-btn");

  if (refreshBtn) {
    refreshBtn.addEventListener("click", async () => {
      await loadPortfolio({ forceRefresh: false });
      await refreshDiagnosticsAndRecords();
      showToast("Diagnostics and local records refreshed.");
    });
  }

  if (clearBtn) {
    clearBtn.addEventListener("click", async () => {
      await clearAllCaches();
      await loadPortfolio({ forceRefresh: true });
      await refreshDiagnosticsAndRecords();
      showToast("Client & Server caches cleared and re-fetched from SQLite3.");
    });
  }
}

/**
 * Pre-fill Contact Form when user clicks "Request This Service" on any service card.
 */
function prefillServiceInquiry(serviceTitle) {
  const select = document.getElementById("inq-service");
  const contactPanel = document.getElementById("contact-form-panel");
  const nameInput = document.getElementById("inq-name");

  if (select) {
    const matchingOption = Array.from(select.options).find((opt) =>
      opt.value.toLowerCase().includes(serviceTitle.split(" ")[0].toLowerCase())
    );
    if (matchingOption) select.value = matchingOption.value;
    select.dispatchEvent(new Event("change", { bubbles: true }));
  }

  if (contactPanel) {
    contactPanel.scrollIntoView({ behavior: "smooth" });
  }
  if (nameInput) {
    setTimeout(() => nameInput.focus(), 350);
  }
  showToast(`Selected "${serviceTitle}" in the inquiry form.`);
}

/**
 * Transfer an interactive Estimator configuration directly into the Inquiry form.
 */
function attachEstimateToInquiryForm(estimate) {
  const serviceSelect = document.getElementById("inq-service");
  const scopeInput = document.getElementById("inq-scope");
  const contactPanel = document.getElementById("contact-form-panel");

  if (serviceSelect && estimate.serviceOptionValue) {
    serviceSelect.value = estimate.serviceOptionValue;
  }
  if (scopeInput) {
    scopeInput.value = `${estimate.title} | ${estimate.timeline} (${estimate.effort})`;
    scopeInput.dispatchEvent(new Event("input", { bubbles: true }));
  }
  if (contactPanel) {
    contactPanel.scrollIntoView({ behavior: "smooth" });
  }
  showToast("Scope estimate attached to the inquiry form.");
}

/* ==========================================================================
   Accessible Modal Dialog Management (Case Study & Enrollment)
   ========================================================================== */
function initModals() {
  document.querySelectorAll("[data-close-modal]").forEach((btn) => {
    btn.addEventListener("click", closeAllModals);
  });

  document.querySelectorAll(".modal-backdrop").forEach((backdrop) => {
    backdrop.addEventListener("click", (event) => {
      if (event.target === backdrop) closeAllModals();
    });
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeAllModals();
  });
}

function openCaseStudyModal(project) {
  const modal = document.getElementById("case-study-modal");
  if (!modal) return;

  AppState.lastFocusedElement = document.activeElement;
  document.getElementById("modal-project-category").textContent = project.category;
  document.getElementById("modal-project-title").textContent = project.title;
  document.getElementById("modal-project-client").textContent = `${project.client_type} • ${project.year}`;

  document.getElementById("modal-project-body").innerHTML = `
    <div class="case-section">
      <h4>Business Challenge</h4>
      <p>${escapeHtml(project.problem)}</p>
    </div>
    <div class="case-section">
      <h4>Implemented Solution</h4>
      <p>${escapeHtml(project.solution)}</p>
    </div>
    <div class="case-section">
      <h4>Measurable Impact</h4>
      <ul class="check-list">
        ${project.impact.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}
      </ul>
    </div>
    <div class="case-section">
      <h4>Tools &amp; Standards Applied</h4>
      <div class="tag-list">
        ${project.stack.map((tech) => `<span class="tag">${escapeHtml(tech)}</span>`).join("")}
      </div>
    </div>
  `;

  modal.hidden = false;
  const closeBtn = modal.querySelector(".modal-close");
  if (closeBtn) closeBtn.focus();
}

function openEnrollmentModal(course) {
  const modal = document.getElementById("enrollment-modal");
  if (!modal) return;

  AppState.lastFocusedElement = document.activeElement;
  document.getElementById("modal-enroll-title").textContent = `Enroll: ${course.title}`;
  document.getElementById("modal-enroll-subtitle").textContent = `${course.duration} • ${course.format}`;
  document.getElementById("enroll-course-id").value = course.id;
  document.getElementById("enroll-course-title").value = course.title;

  modal.hidden = false;
  const nameInput = document.getElementById("enroll-name");
  if (nameInput) nameInput.focus();
}

function closeAllModals() {
  document.querySelectorAll(".modal-backdrop").forEach((modal) => {
    modal.hidden = true;
  });
  if (AppState.lastFocusedElement && typeof AppState.lastFocusedElement.focus === "function") {
    AppState.lastFocusedElement.focus();
    AppState.lastFocusedElement = null;
  }
}

/**
 * Display an accessible toast notification in `#toast-region`.
 */
function showToast(message, isError = false) {
  const region = document.getElementById("toast-region");
  if (!region) return;

  const toast = document.createElement("div");
  toast.className = `toast ${isError ? "toast-error" : ""}`;
  toast.textContent = message;
  region.appendChild(toast);

  setTimeout(() => {
    toast.remove();
  }, 4500);
}
