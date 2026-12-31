# Setup, Execution & Operations Guide

This guide provides step-by-step instructions for setting up, running, configuring, testing, backing up, and deploying the Account Manager Portfolio website.

---

## 1. Prerequisites

Because the solution uses strictly standard HTML5, CSS3, JavaScript, and the Python 3 Standard Library, **no package installation (`pip` or `npm`) is required**.

| Component | Minimum Requirement | Verification Command |
| :--- | :--- | :--- |
| **Python** | Python 3.10+ (tested on Python 3.14) | `python --version` |
| **Web Browser** | Modern Chromium (Edge/Chrome), Firefox, or Safari | Standard desktop/mobile browser |
| **Operating System** | Windows 10/11, Linux, or macOS | PowerShell / Bash / Terminal |
| **Disk Space** | < 5 MB (including database & documentation) | N/A |

---

## 2. Project Directory Structure

```text
account-manager-portfolio/
├── server.py                        # Main CLI entry point (launches threaded HTTP server)
├── README.md                        # Quick-start reference & documentation links
├── backend/
│   ├── __init__.py                  # Backend package marker
│   ├── config.py                    # Centralized host, port, paths & cache TTL settings
│   ├── cache.py                     # Thread-safe in-memory TTL cache + SHA-256 ETag utility
│   ├── database.py                  # Local SQLite3 schema, JSON seeder & validated CRUD layer
│   └── router.py                    # HTTP routing, static server, gzip, ETag/304 & security headers
├── data/
│   ├── seed_data.json               # Single source of truth for portfolio content
│   └── portfolio.db                 # Auto-created local SQLite3 database file
├── public/
│   ├── index.html                   # Semantic WCAG 2.1 AA multi-section web interface
│   ├── sw.js                        # Service Worker (offline static + API fallback caching)
│   ├── manifest.json                # Web App Manifest
│   ├── favicon.svg                  # Vector monogram icon
│   ├── css/
│   │   ├── variables.css            # Design system tokens (Light & Dark mode palettes)
│   │   ├── base.css                 # Reset, typography & accessibility helpers
│   │   ├── layout.css               # Grids, sticky multi-level dropdown navbar & footer
│   │   ├── components.css           # Cards, buttons, forms, filters, modals & toasts
│   │   └── sections.css             # Visual styling for all 7 portfolio sections
│   └── js/
│       ├── config.js                # Frontend endpoint URLs & localStorage key constants
│       ├── storage.js               # Safe browser localStorage & client-side TTL cache
│       ├── api.js                   # Cache-aware fetch client (ETag/304 + offline fallback)
│       ├── navigation.js            # Multi-level keyboard dropdowns, mobile drawer & theme
│       ├── renderer.js              # XSS-safe dynamic DOM rendering for all sections
│       ├── estimator.js             # Interactive Scope Estimator + local saved quotes
│       ├── forms.js                 # Validated Inquiry & Enrollment forms with auto-drafting
│       └── app.js                   # Application bootstrap, modals, SW & diagnostics hub
├── tests/
│   └── test_suite.py                # Automated unittest suite (DB, Cache, API, ETag/304)
└── docs/
    ├── MANAGEMENT_PROPOSAL_AND_DOCUMENTATION.md
    ├── SETUP_AND_RUN_GUIDE.md       # (This file)
    ├── ARCHITECTURE_DESIGN.md
    └── SDLC_AND_PROCESS.md
```

---

## 3. Step-by-Step Setup & Running the Website

### Step 1: Open a Terminal in the Project Root
On Windows PowerShell:
```powershell
cd C:\Users\USER\.gemini\antigravity\scratch\account-manager-portfolio
```

### Step 2: Start the Application Server
Run the default startup command:
```powershell
python server.py
```

On the very first run, `server.py` automatically:
1. Creates `data/portfolio.db` with WAL journaling enabled.
2. Initializes the relational tables (`portfolio_content`, `inquiries`, `enrollments`).
3. Seeds all profile, credential, service, course, project, and testimonial data from `data/seed_data.json`.
4. Starts the multi-threaded HTTP server on `http://127.0.0.1:8000/`.

You will see confirmation output similar to:
```text
====================================================================
 Account Manager & Full-Stack Developer Portfolio v1.0.0
====================================================================
 Local URL     : http://127.0.0.1:8000/
 Health Check  : http://127.0.0.1:8000/api/health
 Local SQLite  : ...\data\portfolio.db
 API Cache TTL : 300s (ETag + 304 + Gzip enabled)
 Press Ctrl+C to stop the server cleanly.
====================================================================
```

### Step 3: Access the Website
Open any modern browser and navigate to:
- **Portfolio Website:** `http://127.0.0.1:8000/`
- **Health & Cache Telemetry JSON:** `http://127.0.0.1:8000/api/health`

### Step 4: Stopping the Server
Press **`Ctrl + C`** in the terminal window to close all sockets and SQLite connections cleanly.

---

## 4. Command-Line & Environment Configuration

You can customize runtime parameters via CLI flags or environment variables without editing source code:

### CLI Flags
```powershell
# Run on a custom port (e.g., 8080)
python server.py --port 8080

# Bind to all local network interfaces (for LAN review by management)
python server.py --host 0.0.0.0 --port 8000

# Refresh portfolio reference content after editing data/seed_data.json
# (Preserves existing inquiries and enrollments!)
python server.py --reset-db
```

### Environment Variables
| Variable | Default | Purpose |
| :--- | :--- | :--- |
| `PORTFOLIO_HOST` | `127.0.0.1` | Host interface to bind |
| `PORTFOLIO_PORT` | `8000` | TCP listening port |
| `PORTFOLIO_DB_PATH` | `data/portfolio.db` | Custom path for the local SQLite database file |
| `PORTFOLIO_API_CACHE_TTL` | `300` | Server-side in-memory cache TTL in seconds |

---

## 5. Updating Content & Managing Local Data

### Updating Profile, Services, Courses, or Case Studies
1. Open `data/seed_data.json` in any text editor.
2. Modify fields (such as `profile.full_name`, `services`, `courses`, or `projects`).
3. Save the file and restart the server with `--reset-db`:
   ```powershell
   python server.py --reset-db
   ```
   > **Note:** `--reset-db` updates only the `portfolio_content` reference table; all saved client inquiries and student enrollments remain safely intact.

### Backing Up Local Data
All persisted database records live in `data/portfolio.db`. To create a clean backup:
```powershell
Copy-Item -Path ".\data\portfolio.db" -Destination ".\data\portfolio_backup_$(Get-Date -Format 'yyyyMMdd').db"
```

### Exporting Inquiries or Enrollments to CSV (for Excel)
Because the Account Manager works heavily with Excel, stored inquiries can be exported straight to CSV using Python:
```powershell
python -c "import sqlite3, csv; c=sqlite3.connect('data/portfolio.db'); rows=c.execute('SELECT * FROM inquiries').fetchall(); cols=[d[0] for d in c.execute('SELECT * FROM inquiries').description]; w=csv.writer(open('inquiries_export.csv','w',newline='',encoding='utf-8')); w.writerow(cols); w.writerows(rows); print('Exported', len(rows), 'inquiries.')"
```

---

## 6. Running Automated Verification Tests

Execute the included Python `unittest` test suite to validate database integrity, caching hit/miss/invalidation, HTTP `304 Not Modified` ETag behavior, security traversal guards, and form validation:

```powershell
python -m unittest discover -s tests -v
```

---

## 7. Production Deployment Guidance (Go-Live)

When management approves publishing the site to a public domain (e.g., `https://timco-advisory.com`):
1. **Reverse Proxy & TLS (HTTPS):** Run `python server.py --host 127.0.0.1 --port 8000` as a background system service (Windows Task Scheduler/NSSM or Linux `systemd`) behind **Nginx**, **Caddy**, or **IIS** with a valid SSL/TLS certificate (Let's Encrypt). Note: Service Workers require HTTPS in public production (browsers allow `http://127.0.0.1` and `http://localhost` for local development).
2. **Firewall Policy:** Expose only ports `80` (redirect to HTTPS) and `443` publicly; keep port `8000` bound to `127.0.0.1`.
3. **Scheduled Backups:** Configure a daily cron/scheduled task copying `data/portfolio.db` to encrypted off-machine backup storage.

---

## 8. Troubleshooting

| Symptom | Cause | Resolution |
| :--- | :--- | :--- |
| `OSError: [WinError 10048] Only one usage of each socket address` | Port `8000` is already in use by another process. | Run `python server.py --port 8080` or stop the conflicting process. |
| Browser shows older content after editing `seed_data.json` | Multi-layer cache is serving the previous version. | Restart with `python server.py --reset-db` and click **Clear Client & Server Cache** in the Diagnostics Hub (`#local-hub`). |
| Service Worker shows `Inactive` | Site opened via `file://` instead of `http://127.0.0.1:8000`. | Always access the website via the Python server URL `http://127.0.0.1:8000/`. |
