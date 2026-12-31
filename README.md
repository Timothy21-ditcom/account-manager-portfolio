# Account Manager & Certified Microsoft Full-Stack Developer Portfolio

> **A zero-dependency, WCAG 2.1 AA accessible, locally persisted, and multi-layer cached portfolio platform built strictly with HTML5, CSS3, Vanilla JavaScript (ES6+), and Python 3.**

## Overview

This web platform showcases our newly appointed **Account Manager**—a Professional Accountant who completed the **Microsoft Full-Stack Developer Professional Certificate via Coursera (December 2026)**, teaches **Excel, Accounting, and Tax**, and offers **part-time external client services** in Accounting, Excel Automation, Tax Advisory, and Full-Stack Business Applications.

- **Direct Email:** `timco760@gmail.com`
- **Direct Phone:** `09032195989`
- **Technology Stack:** Pure HTML5, CSS3, JavaScript (ES6 Modules + Service Worker), and Python 3 Standard Library (`http.server`, `sqlite3`, `gzip`, `hashlib`, `json`)

---

## Quick Start (30 Seconds)

```powershell
# 1. Navigate to the project folder
cd C:\Users\USER\.gemini\antigravity\scratch\account-manager-portfolio

# 2. Start the Python web server (auto-creates local SQLite DB on first run)
python server.py

# 3. Open in your browser
#    http://127.0.0.1:8000/
```

Run the automated test suite:

```powershell
python -m unittest discover -s tests -v
```

---

## Management & Engineering Documentation Index

All documentation required for executive review, operational handover, and go-live approval is located in `/docs`:

1. **[Management Proposal & Executive Documentation](docs/MANAGEMENT_PROPOSAL_AND_DOCUMENTATION.md)** — Executive overview, business objectives, compliance checklist, risk controls, and Management Go-Live Sign-Off form.
2. **[Setup, Run & Operations Guide](docs/SETUP_AND_RUN_GUIDE.md)** — Prerequisites, directory structure, running/configuring the server, updating content, SQLite backups, cache controls, and production deployment steps.
3. **[System Architecture Design](docs/ARCHITECTURE_DESIGN.md)** — 3-tier architecture diagrams, local SQLite3 & `localStorage` data schemas, 4-layer caching design, REST API contract, security headers, WCAG accessibility, and scalability roadmap.
4. **[Software Development Process (SDLC)](docs/SDLC_AND_PROCESS.md)** — End-to-end engineering methodology, requirements traceability matrix, UI/UX rationale, code modularity standards, QA strategy, and post-launch maintenance plan.
