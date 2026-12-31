# Architectural Design Document (ADD)

**System:** Account Manager & Certified Microsoft Full-Stack Developer Portfolio Platform  
**Architecture Style:** Modular 3-Tier Web Application with Multi-Layer Caching & Dual Local Persistence  
**Technology Constraint:** Strictly HTML5, CSS3, Vanilla JavaScript (ES6+), and Python 3  

---

## 1. High-Level System Architecture

The system follows a clean **3-Tier Client-Server Architecture** designed for high performance, clear separation of concerns, offline resilience, and effortless maintainability.

```mermaid
flowchart TB
    subgraph Client["Tier 1: Presentation & Client Runtime (Browser)"]
        UI["HTML5 Semantic UI + Modular CSS3 (Light/Dark)"]
        JS["ES6 Vanilla JS Modules\n(app, navigation, renderer, estimator, forms)"]
        L1["Cache Layer 1: Browser localStorage\n(TTL Data Cache, Drafts, Saved Estimates, Theme)"]
        SW["Cache Layer 2: Service Worker (sw.js)\n(Static Cache-First + API Network-First Fallback)"]
    end

    subgraph Server["Tier 2: Application & API Server (Python 3 ThreadingHTTPServer)"]
        Router["backend/router.py\n(Static Server, Gzip, CSP, ETag/304, REST API)"]
        L3["Cache Layer 3: In-Memory Thread-Safe TTL Cache\n(backend/cache.py — SHA-256 ETags & Hit Metrics)"]
        Validator["Input Validation & Business Rules"]
    end

    subgraph Storage["Tier 3: Local Persistence Layer"]
        DB[("data/portfolio.db\nLocal SQLite3 (WAL Mode)")]
        Seed["data/seed_data.json\nDeclarative Content Source"]
    end

    UI <--> JS
    JS <--> L1
    JS <--> SW
    SW <-->|"HTTP/1.1 + Gzip + If-None-Match (ETag)"| Router
    Router <--> L3
    Router --> Validator
    Validator <--> DB
    Seed -.->|"Initial / --reset-db Seed"| DB
```

---

## 2. Layer-by-Layer Component Responsibilities

### 2.1 Presentation Tier (`public/`)
- **`index.html`**: Semantic HTML5 document structured into strict accessibility landmarks (`<header>`, `<nav>`, `<main>`, 7 `<section>` blocks, `<aside>`, `<footer>`, `<dialog>`-style ARIA modals, and an `aria-live="polite"` toast container).
- **Modular CSS (`public/css/`)**: Separated by concern using CSS Custom Properties (`variables.css`) so brand colors, spacing, typography, and Light/Dark themes are centrally controlled without duplicating rules.
- **Modular ES6 JavaScript (`public/js/`)**:
  - `config.js`: Single registry of API routes, cache TTLs, and `localStorage` keys.
  - `storage.js`: Safe JSON wrapper over `localStorage` + timestamped `ClientCache`.
  - `api.js`: Cache-first / ETag-aware HTTP client with automatic offline fallback.
  - `navigation.js`: Accessible multi-level dropdown navigation, mobile drawer, IntersectionObserver scrollspy, and persistent theme toggle.
  - `renderer.js`: XSS-safe DOM hydration using `escapeHtml()` for all dynamic sections.
  - `estimator.js`: Interactive service/training scope planner storing quotes locally.
  - `forms.js`: Real-time validation, auto-saved drafts, and dual persistence for inquiries and course enrollments.
  - `app.js`: Application entry controller coordinating state, modals, Service Worker registration, and the live Diagnostics Hub.

### 2.2 Application Tier (`backend/` & `server.py`)
- **`server.py`**: Bootstraps `PortfolioDatabase`, `TTLCache`, and Python's `ThreadingHTTPServer`, enabling concurrent request processing across threads.
- **`backend/config.py`**: Centralizes configuration defaults and environment variable overrides.
- **`backend/cache.py`**: Implements `TTLCache` protected by `threading.RLock`, storing raw serialized bytes and SHA-256 ETags, plus live hit/miss/invalidation telemetry.
- **`backend/router.py`**:
  - Serves static assets with canonical path checking (preventing `../` traversal).
  - Applies Gzip compression automatically to compressible responses $\ge 1\text{ KB}$.
  - Injects security headers (`Content-Security-Policy`, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`).
  - Handles REST endpoints with explicit cache invalidation on writes.

### 2.3 Local Data Persistence Tier (`data/`)
- **`data/seed_data.json`**: Human-editable JSON defining the Account Manager's profile, credentials, services, training courses, portfolio case studies, and client endorsements.
- **`data/portfolio.db`**: Local **SQLite3** relational database configured with `PRAGMA journal_mode = WAL` (Write-Ahead Logging) and `PRAGMA foreign_keys = ON` for fast concurrent reads and ACID write durability.

---

## 3. Data Model & Entity-Relationship Design

```mermaid
erDiagram
    PORTFOLIO_CONTENT {
        TEXT section_key PK "profile, credentials, skills, services, courses, projects, testimonials"
        TEXT payload_json "Validated JSON payload"
        TEXT updated_at "ISO-8601 UTC timestamp"
    }

    INQUIRIES {
        INTEGER id PK "AUTOINCREMENT"
        TEXT full_name "NOT NULL (2-120 chars)"
        TEXT email "NOT NULL (validated email)"
        TEXT phone "Optional"
        TEXT organization "Optional"
        TEXT service_category "Accounting, Excel, Tax, Training, Full-Stack"
        TEXT engagement_type "Retainer, Project, Coaching, Advisory"
        TEXT message "NOT NULL (10-3000 chars)"
        TEXT estimated_scope "Optional attached estimator summary"
        TEXT status "Default: Received"
        TEXT created_at "ISO-8601 UTC timestamp"
    }

    ENROLLMENTS {
        INTEGER id PK "AUTOINCREMENT"
        TEXT student_name "NOT NULL (2-120 chars)"
        TEXT email "NOT NULL (validated email)"
        TEXT phone "Optional"
        TEXT course_id "course-excel | course-accounting | course-tax"
        TEXT course_title "Course display title"
        TEXT preferred_format "Live Cohort | 1-on-1 | Corporate Workshop"
        TEXT experience_level "Beginner | Intermediate | Advanced"
        TEXT notes "Optional goals"
        TEXT status "Default: Pending Confirmation"
        TEXT created_at "ISO-8601 UTC timestamp"
    }
```

### Browser Local Storage Schema (`window.localStorage`)
| Key | Data Stored | Purpose |
| :--- | :--- | :--- |
| `timco_portfolio_theme` | `"light"` or `"dark"` | Persists user's visual theme preference |
| `timco_cache_portfolio_v1` | `{ data, etag, savedAt, expiresAt }` | Client-side TTL cache (5-minute TTL) + ETag validation |
| `timco_saved_estimates_v1` | Array of up to 6 estimator configs | Locally saved client scope estimates |
| `timco_inquiry_draft_v1` | Key-value form fields | Auto-saved inquiry draft preventing accidental data loss |
| `timco_local_inquiries_v1` | Array of recent inquiry submissions | Offline mirror of submitted inquiries |
| `timco_local_enrollments_v1` | Array of recent course enrollments | Offline mirror of submitted enrollments |
| `timco_project_filter_v1` | Selected project category string | Remembers user's active portfolio filter |

---

## 4. Four-Layer Caching Architecture

To guarantee rapid response times and resilience under poor connectivity, caching is engineered across four coordinated layers:

```mermaid
sequenceDiagram
    participant User as Browser UI
    participant L1 as LocalStorage TTL Cache
    participant SW as Service Worker (CacheStorage)
    participant PyCache as Python In-Memory TTL Cache
    participant DB as Local SQLite3 DB

    User->>L1: Request /api/portfolio
    alt Fresh in LocalStorage (< 5 min)
        L1-->>User: Instant Return (0 ms network)
    else Stale or Missing
        User->>SW: fetch(/api/portfolio, If-None-Match: ETag)
        SW->>PyCache: Forward HTTP Request
        alt ETag Matches Server Cache
            PyCache-->>SW: 304 Not Modified (0-byte body)
            SW-->>User: Refresh TTL & serve cached JSON
        else Cache HIT on Server
            PyCache-->>SW: 200 OK (X-Cache: HIT, Gzip)
            SW-->>User: Update caches & render
        else Cache MISS on Server
            PyCache->>DB: SELECT portfolio_content + counts
            DB-->>PyCache: Rows
            PyCache-->>SW: 200 OK (X-Cache: MISS, ETag, Gzip)
            SW-->>User: Store in SW + LocalStorage & render
        end
    end
```

### Cache Invalidation Policy
- **On `POST /api/inquiries`:** Server immediately invalidates `api:portfolio` and all `api:inquiries:*` keys; client invalidates `timco_cache_portfolio_v1`.
- **On `POST /api/enrollments`:** Server immediately invalidates `api:portfolio` and all `api:enrollments:*` keys; client invalidates `timco_cache_portfolio_v1`.
- **Manual Audit Reset:** `POST /api/cache/clear` + browser `caches.delete()` accessible from the Management Diagnostics Hub.
- **Static Assets:** `Cache-Control` max-age ranges from `60s` (`index.html`) to `86400s` (CSS/JS) to `604800s` (SVG/icons), while `sw.js` always uses `no-cache, no-store, must-revalidate` so browser updates propagate immediately.

---

## 5. REST API Contract

| Method | Endpoint | Caching Policy | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/portfolio` | Server TTL (300s) + ETag/304 + Client TTL | Returns complete portfolio content and summary record counts. |
| `GET` | `/api/inquiries?limit=25` | Server TTL (60s) + ETag/304 | Lists recent client service inquiries stored in SQLite3. |
| `POST` | `/api/inquiries` | `no-store` (invalidates read caches) | Validates and persists a new client inquiry (`201 Created`). |
| `GET` | `/api/enrollments?limit=25` | Server TTL (60s) + ETag/304 | Lists recent Excel/Accounting/Tax training enrollments. |
| `POST` | `/api/enrollments` | `no-store` (invalidates read caches) | Validates and persists a new course enrollment (`201 Created`). |
| `GET` | `/api/cache-stats` | `no-store` | Exposes live server cache hits, misses, hit rate %, and active keys. |
| `POST` | `/api/cache/clear` | `no-store` | Flushes all server-side TTL cache entries. |
| `GET` | `/api/health` | `no-store` | Operational health probe returning version, DB filename, and cache stats. |

---

## 6. Accessibility & Scalability Architecture

### Accessibility (WCAG 2.1 AA)
- **Keyboard-First Navigation:** Skip-to-content link, `ArrowDown`/`ArrowUp`/`Escape` dropdown menu control, visible 3px focus rings, modal focus restoration.
- **Screen Reader Semantics:** Proper landmark roles, ARIA `menubar`/`menu`/`tablist`/`progressbar`/`dialog`, and live status regions (`aria-live="polite"`).
- **Visual Comfort:** High-contrast light and dark palettes ($\ge 4.5:1$ text contrast) and `@media (prefers-reduced-motion: reduce)` support.

### Future Scalability Roadmap
Because the backend cleanly separates `router.py`, `cache.py`, and `database.py`:
1. **Horizontal Scale:** `TTLCache` can be swapped for Redis while preserving the exact `get/set/invalidate` interface.
2. **Database Upgrade:** `PortfolioDatabase` can migrate from SQLite3 to PostgreSQL/SQL Server without changing a single route or frontend module.
3. **Notification Integrations:** SMTP email alerts to `timco760@gmail.com` can be attached as a post-commit hook inside `create_inquiry()` and `create_enrollment()`.
