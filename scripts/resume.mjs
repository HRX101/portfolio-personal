/**
 * Generates the full resume PDF from the site's single source of truth.
 *
 * The Resume buttons point at `/resume.pdf` and use the `download` attribute;
 * without this file they 404. Rather than maintaining a second copy of the
 * content, this script loads `src/data/content.ts` through Vite (the same
 * pattern as `scripts/seo.mjs`), renders a print-ready document, and uses the
 * Playwright Chromium that the acceptance scripts already require to write
 * `public/resume.pdf`.
 *
 * Run with:  npm run resume
 */
import { mkdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const ROOT = join(fileURLToPath(import.meta.url), '..', '..');
const OUT = join(ROOT, 'public', 'resume.pdf');

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => {
    switch (char) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '"':
        return '&quot;';
      default:
        return '&#39;';
    }
  });
}

function link(href, label) {
  return `<a href="${escapeHtml(href)}">${escapeHtml(label)}</a>`;
}

function list(items) {
  if (!items?.length) return '';
  return `<ul>${items.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul>`;
}

async function loadContent() {
  const server = await createServer({
    root: ROOT,
    logLevel: 'error',
    server: { middlewareMode: true },
  });
  try {
    const mod = await server.ssrLoadModule('/src/data/content.ts');
    return {
      IDENTITY: mod.IDENTITY,
      SUMMARY: mod.SUMMARY,
      STATIONS: mod.STATIONS,
    };
  } finally {
    await server.close();
  }
}

function stationOf(stations, id) {
  const station = stations.find((candidate) => candidate.id === id);
  if (!station) throw new Error(`Missing station "${id}" in content.ts`);
  return station;
}

function buildHtml({ IDENTITY, SUMMARY, STATIONS }) {
  const about = stationOf(STATIONS, 'about');
  const experience = stationOf(STATIONS, 'experience');
  const freelance = stationOf(STATIONS, 'freelance');
  const research = stationOf(STATIONS, 'research');
  const achievements = stationOf(STATIONS, 'achievements');
  const contact = stationOf(STATIONS, 'contact');

  const contactLinks = IDENTITY.links
    .map((item) => link(item.href, item.label === 'Email' ? IDENTITY.email : item.label))
    .join(' &middot; ');

  const skills = about.skillGroups
    .map(
      (group) => `
        <div class="item">
          <h3>${escapeHtml(group.label)}</h3>
          <p class="meta">${escapeHtml(group.blurb)}</p>
          <p>${group.skills
            .map(
              (skill) => `<strong>${escapeHtml(skill.name)}</strong> — ${escapeHtml(skill.detail)}`,
            )
            .join(' &middot; ')}</p>
        </div>`,
    )
    .join('');

  const roles = experience.roles
    .map(
      (role) => `
        <div class="item">
          <div class="row">
            <h3>${escapeHtml(role.company)} — ${escapeHtml(role.role)}</h3>
            <span class="meta">${escapeHtml(role.period)}</span>
          </div>
          <p class="meta">${escapeHtml([role.workMode, role.location].filter(Boolean).join(' · '))}</p>
          <p class="tags">${escapeHtml(role.stack.join(' · '))}</p>
          ${role.projects
            .map(
              (project) => `
                <div class="project">
                  <h4>${escapeHtml(project.name)}</h4>
                  <p>${escapeHtml(project.summary)}</p>
                  ${list(project.highlights)}
                </div>`,
            )
            .join('')}
        </div>`,
    )
    .join('');

  const freelanceProjects = freelance.projects
    .map(
      (project) => `
        <div class="item">
          <div class="row">
            <h3>${escapeHtml(project.title)}</h3>
            <span class="meta">${escapeHtml(project.role)}</span>
          </div>
          <p>${escapeHtml(project.description)}</p>
          <p class="tags">${escapeHtml(project.tags.join(' · '))}</p>
          ${list(project.outcomes)}
          ${
            project.link
              ? `<p class="meta">${link(project.link, project.linkLabel ?? project.link)}</p>`
              : ''
          }
        </div>`,
    )
    .join('');

  const publications = research.publications
    .map(
      (publication) => `
        <li>
          ${escapeHtml(publication.title)}
          ${publication.venue ? `<span class="meta"> — ${escapeHtml(publication.venue)}</span>` : ''}
          ${publication.year ? `<span class="meta"> (${escapeHtml(publication.year)})</span>` : ''}
        </li>`,
    )
    .join('');

  const awards = achievements.achievements
    .map(
      (award) => `
        <li>
          ${escapeHtml(award.title)}
          <span class="meta"> — ${escapeHtml(award.issuer)}${award.year ? `, ${escapeHtml(award.year)}` : ''}</span>
        </li>`,
    )
    .join('');

  const community = achievements.community
    .map(
      (item) => `
        <li>
          <strong>${escapeHtml(item.title)}</strong> — ${escapeHtml(item.detail)}
        </li>`,
    )
    .join('');

  const education = achievements.education
    .map(
      (group) => `
        <div class="item">
          <h3>${escapeHtml(group.label)}</h3>
          <ul>
            ${group.records
              .map(
                (record) => `
                  <li>
                    <strong>${escapeHtml(record.qualification)}</strong> — ${escapeHtml(record.institution)}
                    <span class="meta"> (${escapeHtml(record.period)}) · ${escapeHtml(record.score)}</span>
                  </li>`,
              )
              .join('')}
          </ul>
        </div>`,
    )
    .join('');

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>${escapeHtml(IDENTITY.name)} — Resume</title>
    <style>
      @page { size: A4; margin: 12mm; }
      * { box-sizing: border-box; }
      body {
        margin: 0;
        color: #16181d;
        font-family: 'Segoe UI', system-ui, -apple-system, sans-serif;
        font-size: 10.2pt;
        line-height: 1.35;
      }
      a { color: #0b57d0; text-decoration: none; }
      h1 { margin: 0; font-size: 23pt; line-height: 1.05; letter-spacing: -0.02em; }
      h2 {
        margin: 15px 0 6px;
        padding-bottom: 3px;
        border-bottom: 1.5px solid #16181d;
        font-size: 10.5pt;
        letter-spacing: 0.12em;
        text-transform: uppercase;
        break-after: avoid;
      }
      h3 { margin: 0 0 2px; font-size: 11pt; }
      h4 { margin: 6px 0 1px; font-size: 10.2pt; }
      p { margin: 2px 0; }
      ul { margin: 3px 0 4px 17px; padding: 0; }
      li { margin: 1px 0; }
      .header { display: flex; justify-content: space-between; gap: 18px; align-items: flex-start; }
      .role { margin: 4px 0 0; color: #3b3f48; font-size: 11.5pt; font-weight: 600; }
      .contact { max-width: 43%; text-align: right; font-size: 9pt; line-height: 1.5; }
      .summary { margin-top: 10px; }
      .meta { color: #5b606b; font-size: 9pt; }
      .tags { color: #3b3f48; font-size: 9pt; }
      .row { display: flex; justify-content: space-between; gap: 12px; align-items: baseline; }
      .item { margin-bottom: 9px; break-inside: avoid; }
      .project { margin-top: 4px; break-inside: avoid; }
      .two-col { display: grid; grid-template-columns: 1fr 1fr; gap: 0 22px; }
      @media print { .item, .project { break-inside: avoid; } }
    </style>
  </head>
  <body>
    <header class="header">
      <div>
        <h1>${escapeHtml(IDENTITY.name)}</h1>
        <p class="role">${escapeHtml(IDENTITY.title)}</p>
        <p class="meta">${escapeHtml(IDENTITY.location)}</p>
      </div>
      <div class="contact">
        <p>${link(`mailto:${IDENTITY.email}`, IDENTITY.email)}</p>
        <p>${contactLinks}</p>
      </div>
    </header>

    <section class="summary">
      <h2>Summary</h2>
      <p>${escapeHtml(SUMMARY)}</p>
      ${about.paragraphs
        .slice(1)
        .map((paragraph) => `<p>${escapeHtml(paragraph)}</p>`)
        .join('')}
    </section>

    <section>
      <h2>Skills</h2>
      ${skills}
    </section>

    <section>
      <h2>Experience</h2>
      ${roles}
    </section>

    <section>
      <h2>Freelance Work</h2>
      <p class="meta">${escapeHtml(freelance.note)}</p>
      ${freelanceProjects}
    </section>

    <section>
      <h2>Research &amp; Publications</h2>
      <p>${escapeHtml(research.intro)}</p>
      <p class="tags">${escapeHtml(research.domainTags.join(' · '))}</p>
      <ul>${publications}</ul>
      <p class="meta">${link(research.scholarLink.href, research.scholarLink.label)}</p>
    </section>

    <section>
      <h2>Achievements</h2>
      <ul>${awards}</ul>
      <h3>Community</h3>
      <ul>${community}</ul>
    </section>

    <section>
      <h2>Education</h2>
      ${education}
    </section>

    <section>
      <h2>Languages</h2>
      <p>${escapeHtml(achievements.languages.items.join(' · '))}</p>
    </section>

    <section>
      <h2>Contact</h2>
      <p>${escapeHtml(contact.intro)}</p>
      <p>${link(`mailto:${contact.email}`, contact.email)}</p>
      <p class="meta">${contact.socials.map((social) => link(social.href, social.label)).join(' &middot; ')}</p>
      <p class="meta">${escapeHtml(contact.closing)}</p>
    </section>
  </body>
</html>`;
}

const content = await loadContent();
const html = buildHtml(content);

mkdirSync(dirname(OUT), { recursive: true });

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.setContent(html, { waitUntil: 'load' });
  await page.emulateMedia({ media: 'print' });
  await page.pdf({
    path: OUT,
    format: 'A4',
    printBackground: true,
    preferCSSPageSize: true,
  });
} finally {
  await browser.close();
}

const bytes = statSync(OUT).size;
if (bytes < 2_000) {
  throw new Error(`Resume PDF looks too small (${bytes} bytes): ${OUT}`);
}
console.log(`Wrote ${OUT} (${(bytes / 1024).toFixed(1)} KB)`);
