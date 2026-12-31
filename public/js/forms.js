/**
 * forms.js — Accessible Client Inquiry & Training Enrollment Form Controllers
 *
 * Features:
 * - Client-side accessibility validation (`aria-invalid`, field error alerts)
 * - Automatic draft persistence in `localStorage` so users never lose work
 * - Submissions persisted to Python SQLite3 backend with offline LocalStorage fallback
 * - One-click copy-to-clipboard for email (`timco760@gmail.com`) and phone (`09032195989`)
 */

import { submitEnrollment, submitInquiry } from "./api.js";
import { STORAGE_KEYS } from "./config.js";
import { LocalStore } from "./storage.js";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function initForms({ onNotify, onRecordsChanged, onCloseModals }) {
  initInquiryForm({ onNotify, onRecordsChanged });
  initEnrollmentForm({ onNotify, onRecordsChanged, onCloseModals });
  initCopyButtons(onNotify);
}

/**
 * Initialize main Client Service & Consultation Inquiry Form with auto-drafting.
 */
function initInquiryForm({ onNotify, onRecordsChanged }) {
  const form = document.getElementById("inquiry-form");
  const resetBtn = document.getElementById("inquiry-reset-btn");
  const draftStatus = document.getElementById("draft-status");
  const submitBtn = document.getElementById("inquiry-submit-btn");

  if (!form) return;

  // Restore auto-saved draft from LocalStorage if present
  const savedDraft = LocalStore.get(STORAGE_KEYS.inquiryDraft, null);
  if (savedDraft && typeof savedDraft === "object") {
    Object.entries(savedDraft).forEach(([fieldName, val]) => {
      const field = form.elements.namedItem(fieldName);
      if (field && typeof val === "string") {
        field.value = val;
      }
    });
    if (draftStatus) draftStatus.textContent = "Restored saved local draft";
  }

  // Persist draft on every user input change
  const saveDraft = () => {
    const formData = new FormData(form);
    const draft = Object.fromEntries(formData.entries());
    LocalStore.set(STORAGE_KEYS.inquiryDraft, draft);
    if (draftStatus) draftStatus.textContent = "Draft saved locally";
  };

  form.addEventListener("input", saveDraft);
  form.addEventListener("change", saveDraft);

  if (resetBtn) {
    resetBtn.addEventListener("click", () => {
      form.reset();
      clearFieldErrors(form);
      LocalStore.remove(STORAGE_KEYS.inquiryDraft);
      if (draftStatus) draftStatus.textContent = "Draft cleared";
      onNotify("Inquiry form draft cleared.");
    });
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    clearFieldErrors(form);

    const payload = {
      full_name: form.elements.full_name.value.trim(),
      email: form.elements.email.value.trim(),
      phone: form.elements.phone.value.trim(),
      organization: form.elements.organization.value.trim(),
      service_category: form.elements.service_category.value,
      engagement_type: form.elements.engagement_type.value,
      estimated_scope: form.elements.estimated_scope.value.trim(),
      message: form.elements.message.value.trim(),
    };

    let hasErrors = false;
    if (payload.full_name.length < 2) {
      setFieldError("inq-name", "err-inq-name", "Please enter your full name (at least 2 characters).");
      hasErrors = true;
    }
    if (!EMAIL_REGEX.test(payload.email)) {
      setFieldError("inq-email", "err-inq-email", "Please enter a valid email address.");
      hasErrors = true;
    }
    if (payload.message.length < 10) {
      setFieldError("inq-message", "err-inq-message", "Please share at least 10 characters describing your needs.");
      hasErrors = true;
    }

    if (hasErrors) {
      onNotify("Please correct the highlighted fields before submitting.", true);
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = "Saving Locally...";

    try {
      const result = await submitInquiry(payload);
      form.reset();
      LocalStore.remove(STORAGE_KEYS.inquiryDraft);
      if (draftStatus) draftStatus.textContent = "Inquiry submitted & logged";
      onNotify(`Inquiry logged successfully (${result.persistedTo}).`);
      if (typeof onRecordsChanged === "function") {
        await onRecordsChanged("inquiries");
      }
    } catch (error) {
      onNotify(error.message || "Unable to submit inquiry.", true);
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = "Submit Inquiry Locally";
    }
  });
}

/**
 * Initialize Training Academy Enrollment Modal Form.
 */
function initEnrollmentForm({ onNotify, onRecordsChanged, onCloseModals }) {
  const form = document.getElementById("enrollment-form");
  const submitBtn = document.getElementById("enroll-submit-btn");
  if (!form) return;

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    clearFieldErrors(form);

    const payload = {
      student_name: form.elements.student_name.value.trim(),
      email: form.elements.email.value.trim(),
      phone: form.elements.phone.value.trim(),
      course_id: form.elements.course_id.value,
      course_title: form.elements.course_title.value,
      preferred_format: form.elements.preferred_format.value,
      experience_level: form.elements.experience_level.value,
      notes: form.elements.notes.value.trim(),
    };

    let hasErrors = false;
    if (payload.student_name.length < 2) {
      setFieldError("enroll-name", "err-enroll-name", "Please enter your full name.");
      hasErrors = true;
    }
    if (!EMAIL_REGEX.test(payload.email)) {
      setFieldError("enroll-email", "err-enroll-email", "Please enter a valid email address.");
      hasErrors = true;
    }

    if (hasErrors) return;

    submitBtn.disabled = true;
    submitBtn.textContent = "Saving Enrollment...";

    try {
      const result = await submitEnrollment(payload);
      form.reset();
      if (typeof onCloseModals === "function") onCloseModals();
      onNotify(`Enrollment for "${payload.course_title}" saved (${result.persistedTo}).`);
      if (typeof onRecordsChanged === "function") {
        await onRecordsChanged("enrollments");
      }
    } catch (error) {
      onNotify(error.message || "Unable to submit enrollment.", true);
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = "Confirm Enrollment Request";
    }
  });
}

/**
 * Attach one-click copy-to-clipboard functionality for contact email and phone.
 */
function initCopyButtons(onNotify) {
  document.querySelectorAll("[data-copy]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const text = btn.getAttribute("data-copy");
      try {
        await navigator.clipboard.writeText(text);
        onNotify(`Copied "${text}" to clipboard.`);
      } catch {
        onNotify(`Direct contact: ${text}`);
      }
    });
  });
}

function setFieldError(inputId, errorId, message) {
  const input = document.getElementById(inputId);
  const errEl = document.getElementById(errorId);
  if (input) input.setAttribute("aria-invalid", "true");
  if (errEl) errEl.textContent = message;
}

function clearFieldErrors(form) {
  form.querySelectorAll("[aria-invalid]").forEach((el) => {
    el.removeAttribute("aria-invalid");
  });
  form.querySelectorAll(".field-error").forEach((el) => {
    el.textContent = "";
  });
}
