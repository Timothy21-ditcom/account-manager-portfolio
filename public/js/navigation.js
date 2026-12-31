/**
 * navigation.js — Accessible Multi-Level Navigation, Mobile Drawer, ScrollSpy & Theme Toggle
 *
 * Accessibility features implemented:
 * - Full keyboard control for dropdown sub-menus (Enter, Space, Escape, ArrowDown)
 * - `aria-expanded` synchronization for all dropdown toggles and mobile menu button
 * - Outside-click dismissal of open dropdown menus
 * - Persistent Light/Dark theme switcher saved in `localStorage`
 */

import { STORAGE_KEYS } from "./config.js";
import { LocalStore } from "./storage.js";

export function initNavigation() {
  const nav = document.getElementById("primary-nav");
  const mobileToggle = document.getElementById("mobile-menu-toggle");
  const dropdownItems = Array.from(document.querySelectorAll(".nav-item.has-dropdown"));

  // Helper to close all open desktop/mobile dropdown menus
  const closeAllDropdowns = (exceptItem = null) => {
    dropdownItems.forEach((item) => {
      if (item === exceptItem) return;
      item.classList.remove("open");
      const btn = item.querySelector(".nav-dropdown-toggle");
      if (btn) btn.setAttribute("aria-expanded", "false");
    });
  };

  // Helper to close the mobile navigation drawer
  const closeMobileDrawer = () => {
    if (!nav || !mobileToggle) return;
    nav.classList.remove("mobile-open");
    mobileToggle.setAttribute("aria-expanded", "false");
    mobileToggle.setAttribute("aria-label", "Open navigation menu");
  };

  // Attach accessible click & keyboard handlers to every dropdown sub-menu
  dropdownItems.forEach((item) => {
    const toggle = item.querySelector(".nav-dropdown-toggle");
    const menuLinks = Array.from(item.querySelectorAll(".dropdown-link"));
    if (!toggle) return;

    toggle.addEventListener("click", (event) => {
      event.stopPropagation();
      const willOpen = !item.classList.contains("open");
      closeAllDropdowns(item);
      item.classList.toggle("open", willOpen);
      toggle.setAttribute("aria-expanded", String(willOpen));
    });

    // Keyboard navigation: ArrowDown opens submenu and focuses first item; Escape closes
    toggle.addEventListener("keydown", (event) => {
      if (event.key === "ArrowDown") {
        event.preventDefault();
        closeAllDropdowns(item);
        item.classList.add("open");
        toggle.setAttribute("aria-expanded", "true");
        if (menuLinks[0]) menuLinks[0].focus();
      } else if (event.key === "Escape") {
        closeAllDropdowns();
        toggle.focus();
      }
    });

    menuLinks.forEach((link, idx) => {
      link.addEventListener("click", () => {
        closeAllDropdowns();
        closeMobileDrawer();
      });

      link.addEventListener("keydown", (event) => {
        if (event.key === "Escape") {
          closeAllDropdowns();
          toggle.focus();
        } else if (event.key === "ArrowDown") {
          event.preventDefault();
          const next = menuLinks[(idx + 1) % menuLinks.length];
          if (next) next.focus();
        } else if (event.key === "ArrowUp") {
          event.preventDefault();
          const prev = menuLinks[(idx - 1 + menuLinks.length) % menuLinks.length];
          if (prev) prev.focus();
        }
      });
    });
  });

  // Close dropdowns when clicking anywhere outside navigation
  document.addEventListener("click", (event) => {
    if (!event.target.closest(".primary-nav")) {
      closeAllDropdowns();
    }
  });

  // Close dropdowns or mobile drawer on global Escape key
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      closeAllDropdowns();
      closeMobileDrawer();
    }
  });

  // Mobile hamburger button toggle
  if (mobileToggle && nav) {
    mobileToggle.addEventListener("click", () => {
      const isOpen = nav.classList.toggle("mobile-open");
      mobileToggle.setAttribute("aria-expanded", String(isOpen));
      mobileToggle.setAttribute(
        "aria-label",
        isOpen ? "Close navigation menu" : "Open navigation menu"
      );
    });

    // Close drawer when clicking a direct top-level link (e.g. Home)
    nav.querySelectorAll("a.nav-link").forEach((link) => {
      link.addEventListener("click", closeMobileDrawer);
    });
  }

  initThemeToggle();
  initScrollSpy();
}

/**
 * Light / Dark Theme Toggle backed by browser `localStorage` and OS preference.
 */
function initThemeToggle() {
  const toggleBtn = document.getElementById("theme-toggle");
  const root = document.documentElement;

  const savedTheme = LocalStore.get(STORAGE_KEYS.theme, null);
  const systemPrefersDark =
    window.matchMedia &&
    window.matchMedia("(prefers-color-scheme: dark)").matches;

  const activeTheme = savedTheme || (systemPrefersDark ? "dark" : "light");
  applyTheme(activeTheme);

  if (toggleBtn) {
    toggleBtn.addEventListener("click", () => {
      const nextTheme =
        root.getAttribute("data-theme") === "dark" ? "light" : "dark";
      applyTheme(nextTheme);
      LocalStore.set(STORAGE_KEYS.theme, nextTheme);
    });
  }

  function applyTheme(theme) {
    root.setAttribute("data-theme", theme);
    if (toggleBtn) {
      toggleBtn.setAttribute(
        "aria-label",
        theme === "dark" ? "Switch to light mode" : "Switch to dark mode"
      );
    }
  }
}

/**
 * Lightweight IntersectionObserver scrollspy highlighting active nav section.
 */
function initScrollSpy() {
  const sections = document.querySelectorAll("main > section[id]");
  const navLinks = document.querySelectorAll(".nav-list > .nav-item > .nav-link");
  if (!sections.length || !("IntersectionObserver" in window)) return;

  const sectionToNavIndex = {
    home: 0,
    about: 1,
    services: 2,
    training: 3,
    portfolio: 4,
    estimator: 4,
    contact: 5,
  };

  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        const idx = sectionToNavIndex[entry.target.id];
        if (idx === undefined) return;
        navLinks.forEach((el, i) => el.classList.toggle("active", i === idx));
      });
    },
    { rootMargin: "-35% 0px -55% 0px" }
  );

  sections.forEach((section) => observer.observe(section));
}
