/**
 * renderer.js — Safe Dynamic DOM Rendering & Interactive Content Views
 *
 * Hydrates all portfolio sections from the local SQLite3 API (or client cache)
 * while applying strict HTML escaping to eliminate XSS vulnerabilities.
 */

/**
 * Escape special HTML characters to prevent XSS in dynamically built markup.
 */
export function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Format an ISO timestamp into a concise readable string.
 */
export function formatDateTime(isoString) {
  if (!isoString) return "Just now";
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return date.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/**
 * Render Hero profile details, metrics, and About narrative.
 */
export function renderProfile(profile) {
  if (!profile) return;

  const heroName = document.getElementById("hero-profile-name");
  const brandName = document.getElementById("brand-name");
  const heroSummary = document.getElementById("hero-summary");
  const metricsBar = document.getElementById("hero-metrics");
  const bioContainer = document.getElementById("about-bio-container");

  if (heroName) heroName.textContent = profile.full_name;
  if (brandName) brandName.textContent = profile.full_name.split(" (")[0];
  if (heroSummary) heroSummary.textContent = profile.summary;

  if (metricsBar && Array.isArray(profile.metrics)) {
    metricsBar.innerHTML = profile.metrics
      .map(
        (m) => `
        <div class="metric-item">
          <strong>${escapeHtml(m.value)}</strong>
          <span>${escapeHtml(m.label)}</span>
        </div>`
      )
      .join("");
  }

  if (bioContainer && Array.isArray(profile.bio_paragraphs)) {
    bioContainer.innerHTML = profile.bio_paragraphs
      .map((p) => `<p>${escapeHtml(p)}</p>`)
      .join("");
  }
}

/**
 * Render Credentials & Coursera Microsoft Full-Stack Certification cards.
 */
export function renderCredentials(credentials) {
  const container = document.getElementById("credentials-list");
  if (!container || !Array.isArray(credentials)) return;

  container.innerHTML = credentials
    .map(
      (cred) => `
      <article class="card credential-card ${cred.featured ? "featured" : ""}">
        <div class="credential-meta">
          <span class="badge ${cred.featured ? "badge-emerald" : "badge-navy"}">
            ${escapeHtml(cred.category)}
          </span>
          <span class="pill-note">${escapeHtml(cred.period)}</span>
        </div>
        <h4>${escapeHtml(cred.title)}</h4>
        <div class="credential-inst">${escapeHtml(cred.institution)}</div>
        <p>${escapeHtml(cred.description)}</p>
      </article>`
    )
    .join("");
}

/**
 * Render Categorized Core Competency Matrix with accessible meter bars.
 */
export function renderSkills(skills) {
  const container = document.getElementById("skills-grid");
  if (!container || !Array.isArray(skills)) return;

  container.innerHTML = skills
    .map(
      (group) => `
      <article class="card skill-card">
        <h4>${escapeHtml(group.group)}</h4>
        ${group.items
          .map(
            (skill) => `
            <div class="skill-row">
              <div class="skill-label-row">
                <span>${escapeHtml(skill.name)}</span>
                <span>${Number(skill.level)}%</span>
              </div>
              <div
                class="skill-track"
                role="progressbar"
                aria-label="${escapeHtml(skill.name)}"
                aria-valuenow="${Number(skill.level)}"
                aria-valuemin="0"
                aria-valuemax="100"
              >
                <div class="skill-fill" style="width: ${Number(skill.level)}%"></div>
              </div>
            </div>`
          )
          .join("")}
      </article>`
    )
    .join("");
}

/**
 * Render Part-Time Client Services cards with sub-section anchor IDs.
 */
export function renderServices(services, onRequestService) {
  const container = document.getElementById("services-grid");
  if (!container || !Array.isArray(services)) return;

  container.innerHTML = services
    .map(
      (svc) => `
      <article class="card card-interactive service-card" id="${escapeHtml(svc.id)}">
        <div>
          <div class="service-top">
            <span class="badge badge-emerald">${escapeHtml(svc.category)}</span>
            <span class="pill-note">${escapeHtml(svc.turnaround)}</span>
          </div>
          <h3>${escapeHtml(svc.title)}</h3>
          <p class="service-subtitle">${escapeHtml(svc.subtitle)}</p>
          <p>${escapeHtml(svc.description)}</p>
          <ul class="check-list">
            ${svc.deliverables.map((d) => `<li>${escapeHtml(d)}</li>`).join("")}
          </ul>
        </div>
        <div>
          <div class="service-meta-row">
            <span><strong>Model:</strong> ${escapeHtml(svc.engagement_model)}</span>
          </div>
          <div class="service-footer">
            <a href="#estimator" class="btn btn-outline btn-sm">Estimate Scope</a>
            <button
              type="button"
              class="btn btn-primary btn-sm"
              data-request-service="${escapeHtml(svc.title)}"
            >
              Request This Service
            </button>
          </div>
        </div>
      </article>`
    )
    .join("");

  container.querySelectorAll("[data-request-service]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (typeof onRequestService === "function") {
        onRequestService(btn.getAttribute("data-request-service"));
      }
    });
  });
}

/**
 * Render Excel, Accounting & Tax Training Academy courses with track filtering.
 */
export function renderCourses(courses, filterSlug = "all", onEnrollClick) {
  const container = document.getElementById("courses-grid");
  if (!container || !Array.isArray(courses)) return;

  const visible =
    filterSlug === "all"
      ? courses
      : courses.filter((course) => course.slug === filterSlug);

  container.innerHTML = visible
    .map(
      (course) => `
      <article class="card card-interactive course-card" id="${escapeHtml(course.id)}">
        <div>
          <div class="course-meta">
            <span class="badge badge-gold">${escapeHtml(course.track)}</span>
            <span class="pill-note">${escapeHtml(course.level)}</span>
          </div>
          <h3>${escapeHtml(course.title)}</h3>
          <p>${escapeHtml(course.summary)}</p>
          <div class="course-details">
            <div><strong>Duration:</strong> ${escapeHtml(course.duration)}</div>
            <div><strong>Format:</strong> ${escapeHtml(course.format)}</div>
          </div>
          <ul class="check-list">
            ${course.modules.map((mod) => `<li>${escapeHtml(mod)}</li>`).join("")}
          </ul>
        </div>
        <div class="stack-md">
          <div class="course-outcome">
            <strong>Outcome:</strong> ${escapeHtml(course.outcome)}
          </div>
          <button
            type="button"
            class="btn btn-primary"
            data-enroll-course="${escapeHtml(course.id)}"
          >
            Enroll / Request Syllabus
          </button>
        </div>
      </article>`
    )
    .join("");

  container.querySelectorAll("[data-enroll-course]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const courseId = btn.getAttribute("data-enroll-course");
      const found = courses.find((c) => c.id === courseId);
      if (found && typeof onEnrollClick === "function") {
        onEnrollClick(found);
      }
    });
  });
}

/**
 * Render Portfolio Case Studies with category filter and modal trigger.
 */
export function renderProjects(projects, activeCategory = "All", onOpenCaseStudy) {
  const container = document.getElementById("projects-grid");
  if (!container || !Array.isArray(projects)) return;

  const filtered =
    activeCategory === "All"
      ? projects
      : projects.filter((p) => p.category === activeCategory);

  container.innerHTML = filtered
    .map(
      (proj) => `
      <article class="card card-interactive project-card">
        <div>
          <div class="service-top">
            <span class="badge badge-navy">${escapeHtml(proj.category)}</span>
            <span class="pill-note">${escapeHtml(proj.year)}</span>
          </div>
          <h3>${escapeHtml(proj.title)}</h3>
          <div class="project-client">${escapeHtml(proj.client_type)}</div>
          <p>${escapeHtml(proj.summary)}</p>
          <div class="tag-list">
            ${proj.stack.map((tech) => `<span class="tag">${escapeHtml(tech)}</span>`).join("")}
          </div>
        </div>
        <div class="service-footer">
          <span class="form-hint">${proj.impact.length} quantified outcomes</span>
          <button
            type="button"
            class="btn btn-secondary btn-sm"
            data-case-study="${escapeHtml(proj.id)}"
          >
            Read Case Study
          </button>
        </div>
      </article>`
    )
    .join("");

  container.querySelectorAll("[data-case-study]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.getAttribute("data-case-study");
      const found = projects.find((p) => p.id === id);
      if (found && typeof onOpenCaseStudy === "function") {
        onOpenCaseStudy(found);
      }
    });
  });
}

/**
 * Render Client & Student Endorsements.
 */
export function renderTestimonials(testimonials) {
  const container = document.getElementById("testimonials-grid");
  if (!container || !Array.isArray(testimonials)) return;

  container.innerHTML = testimonials
    .map(
      (item) => `
      <blockquote class="card testimonial-card">
        <p class="testimonial-quote">&ldquo;${escapeHtml(item.quote)}&rdquo;</p>
        <footer class="testimonial-author">
          <strong>${escapeHtml(item.author)}</strong>
          <span>${escapeHtml(item.organization)}</span>
        </footer>
      </blockquote>`
    )
    .join("");
}

/**
 * Render Local SQLite3 / LocalStorage logged inquiries or enrollments in the Management Hub.
 */
export function renderLocalRecords(records, type = "inquiries") {
  const container = document.getElementById("local-records-container");
  if (!container) return;

  if (!Array.isArray(records) || records.length === 0) {
    container.innerHTML = `<p class="empty-state">No ${escapeHtml(type)} recorded yet. Submit the form above to verify local SQLite3 &amp; browser storage.</p>`;
    return;
  }

  if (type === "inquiries") {
    container.innerHTML = records
      .map(
        (rec) => `
        <div class="record-row">
          <div>
            <strong>${escapeHtml(rec.full_name)}</strong>
            <span class="badge badge-navy">${escapeHtml(rec.service_category)}</span>
            <div class="record-meta">
              ${escapeHtml(rec.email)}${rec.organization ? ` &bull; ${escapeHtml(rec.organization)}` : ""} &bull; ${escapeHtml(rec.engagement_type)}
            </div>
            <p class="form-hint" style="margin:0.35rem 0 0;">${escapeHtml(rec.message)}</p>
          </div>
          <div style="text-align:right;">
            <span class="badge badge-emerald">${escapeHtml(rec.status || "Received")}</span>
            <div class="record-meta" style="margin-top:0.25rem;">${escapeHtml(formatDateTime(rec.created_at))}</div>
          </div>
        </div>`
      )
      .join("");
  } else {
    container.innerHTML = records
      .map(
        (rec) => `
        <div class="record-row">
          <div>
            <strong>${escapeHtml(rec.student_name)}</strong>
            <span class="badge badge-gold">${escapeHtml(rec.course_title)}</span>
            <div class="record-meta">
              ${escapeHtml(rec.email)} &bull; ${escapeHtml(rec.preferred_format)} &bull; Level: ${escapeHtml(rec.experience_level)}
            </div>
          </div>
          <div style="text-align:right;">
            <span class="badge badge-emerald">${escapeHtml(rec.status || "Pending Confirmation")}</span>
            <div class="record-meta" style="margin-top:0.25rem;">${escapeHtml(formatDateTime(rec.created_at))}</div>
          </div>
        </div>`
      )
      .join("");
  }
}
