# Software Development Process & Governance Documentation (SDLC)

This document outlines the structured Software Development Life Cycle (SDLC), UI/UX engineering standards, quality assurance methodology, and post-launch maintenance governance applied to build the Account Manager Portfolio Platform.

---

## 1. Development Methodology

We applied an **Iterative Phased SDLC** combining the formal traceability management expects for go-live sign-off with the rapid feedback cycles of modern full-stack engineering.

```mermaid
flowchart LR
    P1["Phase 1\nRequirements &\nDomain Modeling"] --> P2["Phase 2\nUI/UX & System\nArchitecture"]
    P2 --> P3["Phase 3\nBackend & Local\nDB Engineering"]
    P3 --> P4["Phase 4\nAccessible Frontend\n& Caching"]
    P4 --> P5["Phase 5\nAutomated & Manual\nQA Verification"]
    P5 --> P6["Phase 6\nDocumentation &\nManagement Approval"]
```

### Phase Breakdown
1. **Phase 1 — Requirements & Domain Analysis:** Mapped the Account Manager's dual identity (Professional Accountant + Coursera Certified Microsoft Full-Stack Developer completed December 2026), external part-time service catalog (Accounting, Excel, Tax, Full-Stack), training practice (Excel, Accounting, Tax), official contact channels (`timco760@gmail.com`, `09032195989`), strict HTML/CSS/JS/Python tooling constraint, local data storage, and caching requirements.
2. **Phase 2 — UI/UX & System Architecture:** Designed the 3-tier architecture, SQLite3 schema, 4-layer caching strategy, 7-section information hierarchy, multi-level dropdown navigation map, and executive design tokens.
3. **Phase 3 — Backend Engineering:** Implemented `config.py`, `cache.py`, `database.py`, `router.py`, `server.py`, and `seed_data.json` using strictly Python 3 Standard Library modules.
4. **Phase 4 — Frontend & Offline Engineering:** Built semantic HTML5 (`index.html`), 5 modular CSS files, 8 ES6 JavaScript modules, and `sw.js` Service Worker.
5. **Phase 5 — Quality Assurance & Verification:** Authored and executed automated Python integration/unit tests (`tests/test_suite.py`) covering persistence, caching, ETag `304`, validation, and security, followed by live browser and responsive/accessibility verification.
6. **Phase 6 — Documentation & Governance Handover:** Compiled executive, operational, architectural, and SDLC manuals for management examination and sign-off.

---

## 2. UI/UX Design Rationale

### Visual Identity ("Executive Financial Precision meets Systems Engineering")
- **Primary Color (`#0F1E36` Deep Navy):** Communicates institutional accounting authority, trust, and executive leadership.
- **Accent Color (`#0D7A5F` / `#10B981` Ledger Emerald):** Connects directly to financial growth, balanced ledgers, and Microsoft Excel's visual heritage.
- **Secondary Highlight (`#B4791D` Warm Brass):** Differentiates training tracks and verified credentials.
- **Typography Hierarchy:** Editorial serif headings (`Georgia`/`Cambria`) convey executive stature, paired with crisp sans-serif body text (`Segoe UI`/`system-ui`) for readability and monospace (`Cascadia Code`/`Consolas`) with `tabular-nums` for aligned metrics and technical cache diagnostics.
- **Dark Mode Support:** Complete dark token palette respecting `prefers-color-scheme` with manual toggle persisted in `localStorage`.

### Information Architecture (7 Sections + Multi-Level Navigation)
The navigation bar organizes 16 deep-linked sub-sections under 5 intuitive dropdown menus (**About, Services, Training, Portfolio, Contact**) so corporate executives, prospective part-time clients, and training students can jump directly to their exact area of interest in a single click.

---

## 3. Coding Standards & Maintainability Principles

- **Separation of Concerns:** HTML holds semantic structure only; CSS holds styling via centralized tokens; JavaScript is split into single-responsibility ES6 modules; Python separates config, cache, DB, and HTTP routing.
- **Meaningful Comments:** Every module opens with a header explaining its purpose and architecture role, accompanied by docstrings and targeted inline comments on security, caching, validation, and accessibility decisions.
- **Defensive Programming:**
  - Server-side validation never trusts client input.
  - All dynamic HTML strings pass through `escapeHtml()`.
  - `LocalStore` wraps `localStorage` calls in `try/catch` to handle strict browser privacy modes gracefully.
  - SQLite runs in WAL mode with parameterized queries and thread locks (`threading.RLock`).

---

## 4. Quality Assurance & Testing Strategy

### 4.1 Automated Test Suite (`tests/test_suite.py`)
Validates critical system invariants automatically:
1. **Local Database Seeding & Persistence:** Verifies automatic table creation, `seed_data.json` loading, inquiry creation, and training enrollment persistence.
2. **Input Validation & Rejection:** Confirms malformed emails, short names, and short messages return `400 Bad Request` without polluting SQLite.
3. **Multi-Layer Server Caching & ETag `304`:**
   - First `GET /api/portfolio` returns `200 OK` with `X-Cache: MISS` and an `ETag`.
   - Second `GET /api/portfolio` returns `200 OK` with `X-Cache: HIT`.
   - Conditional `GET /api/portfolio` with matching `If-None-Match` returns `304 Not Modified`.
   - `POST /api/inquiries` automatically invalidates cached portfolio/inquiry keys.
4. **Static Asset Delivery & Security Guards:** Verifies `index.html`, CSS, JS, and `sw.js` headers (`Cache-Control`, `Content-Security-Policy`, `X-Content-Type-Options`) and confirms path traversal attempts (`/../server.py`) are blocked.

### 4.2 Manual UX & Accessibility Verification Checklist
- [x] Keyboard-only navigation (`Tab`, `Shift+Tab`, `Enter`, `ArrowDown`/`ArrowUp`, `Escape`) through skip-link, all 5 dropdown menus, filters, forms, and modals.
- [x] Responsive verification at Desktop (`1440px`), Tablet (`768px`), and Mobile (`375px`) widths.
- [x] Light/Dark theme persistence across page reloads.
- [x] Inquiry auto-draft recovery, Estimator local quote storage, and Management Diagnostics Hub live updates.

---

## 5. Post-Launch Maintenance & Change Management

| Maintenance Activity | Recommended Frequency | Owner |
| :--- | :--- | :--- |
| Backup `data/portfolio.db` | Daily (automated) | Operations / Account Manager |
| Review & follow up on logged inquiries/enrollments | Daily / Weekly | Account Manager (`timco760@gmail.com`) |
| Update portfolio case studies / training cohorts in `seed_data.json` | Quarterly | Account Manager |
| Execute `python -m unittest discover -s tests -v` after any edit | Every code change | Developer / Technical Reviewer |
| Renew TLS/HTTPS certificate (if hosted publicly) | Every 60-90 days (automated) | IT / Hosting Operations |
