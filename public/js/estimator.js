/**
 * estimator.js — Interactive Part-Time Service & Training Scope Estimator
 *
 * Showcases dual financial/software utility: lets prospective clients and
 * learners configure scope, inspect deliverables and timelines, persist
 * estimates locally in `localStorage`, and transfer them straight into the
 * inquiry form.
 */

import { STORAGE_KEYS } from "./config.js";
import { LocalStore } from "./storage.js";
import { escapeHtml } from "./renderer.js";

const SERVICE_PROFILES = {
  accounting: {
    label: "Part-Time Accounting & Bookkeeping",
    serviceOptionValue: "Accounting & Bookkeeping",
    baseHours: { individual: "6 - 10 hrs", sme: "12 - 18 hrs/mo", corporate: "25 - 40 hrs/mo" },
    baseTimeline: { standard: "5 - 7 Business Days", priority: "48 - 72 Hours", retainer: "Monthly Close Cycle" },
    deliverables: [
      "General ledger review & journal adjustments",
      "Monthly bank & control account reconciliations",
      "Management Profit & Loss, Balance Sheet & Cash Flow",
    ],
  },
  excel: {
    label: "Excel Financial Model & Dashboard",
    serviceOptionValue: "Excel Automation & Financial Modeling",
    baseHours: { individual: "5 - 8 hrs", sme: "10 - 16 hrs", corporate: "20 - 35 hrs" },
    baseTimeline: { standard: "4 - 7 Business Days", priority: "2 - 3 Business Days", retainer: "Ongoing Model Maintenance" },
    deliverables: [
      "Clean assumptions sheet & dynamic formula engine",
      "Interactive executive KPI dashboard with slicers",
      "Error-checking rules & locked formula documentation",
    ],
  },
  tax: {
    label: "Tax Computation, Filing & Advisory",
    serviceOptionValue: "Tax Computation, Filing & Advisory",
    baseHours: { individual: "3 - 6 hrs", sme: "8 - 14 hrs", corporate: "16 - 28 hrs" },
    baseTimeline: { standard: "3 - 5 Business Days", priority: "24 - 48 Hours", retainer: "Quarterly & Annual Filing Calendar" },
    deliverables: [
      "Detailed tax computation workbook (CIT / VAT / WHT / PAYE)",
      "Reconciliation against financial statements & ledgers",
      "Filing readiness checklist & management advisory summary",
    ],
  },
  training: {
    label: "Excel, Accounting or Tax Training",
    serviceOptionValue: "Excel, Accounting & Tax Training",
    baseHours: { individual: "8 - 12 hrs (1-on-1)", sme: "16 hrs (4-Week Cohort)", corporate: "24 hrs (Team Workshop)" },
    baseTimeline: { standard: "4 - 6 Weeks (Evenings/Weekends)", priority: "2-Week Intensive Bootcamp", retainer: "Quarterly Team Upskilling" },
    deliverables: [
      "Structured curriculum & practical practice workbooks",
      "Live instructor-led sessions with Q&A labs",
      "Reusable templates & completion assessment review",
    ],
  },
  fullstack: {
    label: "Full-Stack Business Web App",
    serviceOptionValue: "Full-Stack Business Web Application",
    baseHours: { individual: "20 - 30 hrs", sme: "35 - 55 hrs", corporate: "60 - 90 hrs" },
    baseTimeline: { standard: "2 - 4 Weeks", priority: "10 - 14 Business Days", retainer: "Build + Monthly Support" },
    deliverables: [
      "Responsive, WCAG-accessible HTML5/CSS3/JS frontend",
      "Python REST API backend with local SQLite3 storage",
      "Multi-layer HTTP/browser caching & deployment docs",
    ],
  },
};

const ADDON_DELIVERABLES = {
  handover: "Executive walkthrough call & written SOP documentation",
  "audit-pack": "Audit-ready supporting schedule & variance trail pack",
  "staff-coaching": "2-hour practical staff handover & Q&A coaching session",
};

export function initEstimator({ onNotify, onAttachToInquiry }) {
  const form = document.getElementById("estimator-form");
  const saveBtn = document.getElementById("save-estimate-btn");
  const applyBtn = document.getElementById("apply-estimate-btn");
  const clearBtn = document.getElementById("clear-estimates-btn");

  if (!form) return;

  const computeCurrentEstimate = () => {
    const serviceKey = document.getElementById("est-service").value;
    const scaleKey = document.getElementById("est-scale").value;
    const urgencyKey = document.getElementById("est-urgency").value;
    const addonNodes = Array.from(form.querySelectorAll('input[name="addons"]:checked'));
    const addons = addonNodes.map((input) => input.value);

    const profile = SERVICE_PROFILES[serviceKey] || SERVICE_PROFILES.accounting;
    const scaleLabel = {
      individual: "Individual / Solo",
      sme: "SME",
      corporate: "Corporate / Team",
    }[scaleKey];

    const deliverables = [
      ...profile.deliverables,
      ...addons.map((key) => ADDON_DELIVERABLES[key]).filter(Boolean),
    ];

    return {
      id: `est-${Date.now()}`,
      serviceKey,
      serviceOptionValue: profile.serviceOptionValue,
      title: `${profile.label} (${scaleLabel})`,
      timeline: profile.baseTimeline[urgencyKey],
      effort: profile.baseHours[scaleKey],
      urgency: urgencyKey,
      deliverables,
      savedAt: new Date().toLocaleDateString(),
    };
  };

  const renderLiveOutput = () => {
    const est = computeCurrentEstimate();
    const titleEl = document.getElementById("est-title");
    const timelineEl = document.getElementById("est-timeline");
    const hoursEl = document.getElementById("est-hours");
    const badgeEl = document.getElementById("est-badge");
    const listEl = document.getElementById("est-deliverables-list");

    if (titleEl) titleEl.textContent = est.title;
    if (timelineEl) timelineEl.textContent = est.timeline;
    if (hoursEl) hoursEl.textContent = est.effort;
    if (badgeEl) {
      badgeEl.textContent =
        est.urgency === "retainer"
          ? "Part-Time Retainer"
          : est.urgency === "priority"
          ? "Priority Express"
          : "Standard Scope";
    }
    if (listEl) {
      listEl.innerHTML = est.deliverables
        .map((item) => `<li>${escapeHtml(item)}</li>`)
        .join("");
    }
    return est;
  };

  const renderSavedEstimates = () => {
    const container = document.getElementById("saved-estimates-list");
    if (!container) return;

    const saved = LocalStore.get(STORAGE_KEYS.savedEstimates, []);
    if (!saved.length) {
      container.innerHTML =
        '<p class="empty-state">No estimates saved yet. Click "Save Estimate Locally" to store one in browser storage.</p>';
      return;
    }

    container.innerHTML = saved
      .map(
        (item) => `
        <div class="saved-estimate-item">
          <div>
            <strong>${escapeHtml(item.title)}</strong>
            <span>${escapeHtml(item.timeline)} &bull; ${escapeHtml(item.effort)} &bull; Saved ${escapeHtml(item.savedAt)}</span>
          </div>
          <button
            type="button"
            class="btn btn-outline btn-sm"
            data-use-saved="${escapeHtml(item.id)}"
          >
            Attach
          </button>
        </div>`
      )
      .join("");

    container.querySelectorAll("[data-use-saved]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-use-saved");
        const found = saved.find((s) => s.id === id);
        if (found && typeof onAttachToInquiry === "function") {
          onAttachToInquiry(found);
        }
      });
    });
  };

  // Recompute whenever any form control changes
  form.addEventListener("change", renderLiveOutput);

  if (saveBtn) {
    saveBtn.addEventListener("click", () => {
      const est = computeCurrentEstimate();
      const existing = LocalStore.get(STORAGE_KEYS.savedEstimates, []);
      const updated = [est, ...existing].slice(0, 6);
      LocalStore.set(STORAGE_KEYS.savedEstimates, updated);
      renderSavedEstimates();
      if (typeof onNotify === "function") {
        onNotify(`Saved "${est.title}" to browser local storage.`);
      }
    });
  }

  if (applyBtn) {
    applyBtn.addEventListener("click", () => {
      const est = computeCurrentEstimate();
      if (typeof onAttachToInquiry === "function") {
        onAttachToInquiry(est);
      }
    });
  }

  if (clearBtn) {
    clearBtn.addEventListener("click", () => {
      LocalStore.remove(STORAGE_KEYS.savedEstimates);
      renderSavedEstimates();
      if (typeof onNotify === "function") {
        onNotify("Cleared locally saved estimates.");
      }
    });
  }

  renderLiveOutput();
  renderSavedEstimates();
}
