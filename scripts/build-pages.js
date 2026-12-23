/**
 * Static documentation and interactive playground site builder.
 * Compiles English and Indonesian Markdown docs into `./dist-site` for GitHub Pages.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { escapeHtml } from '../src/ui/ssr.js';
import { renderPlayground } from '../src/core/playground.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'dist-site');

// Ordered navigation manifest shared by English and Indonesian doc builds
const DOCS = [
  { slug: 'getting-started', title: 'Getting Started', titleId: 'Memulai' },
  { slug: 'routing-and-rpc', title: 'Routing & RPC', titleId: 'Routing & RPC' },
  { slug: 'ui-and-offline', title: 'Reactive UI & Offline', titleId: 'UI Reaktif & Offline' },
  { slug: 'batteries-backend', title: 'Batteries Backend', titleId: 'Backend Batteries' },
  { slug: 'security-and-longevity', title: 'Security & 20-Year Longevity', titleId: 'Keamanan & 20 Tahun' },
  { slug: 'plugins-and-extending', title: 'Plugins & Extending', titleId: 'Plugin & Ekstensi' },
  { slug: 'api-reference', title: 'API Reference', titleId: 'Referensi API' },
  { slug: 'deployment', title: 'Deployment', titleId: 'Deployment' },
  { slug: 'migration-guides', title: 'Migration Guides', titleId: 'Panduan Migrasi' },
  { slug: 'architecture', title: 'Architecture', titleId: 'Arsitektur' },
];

const CURRENT_FRAMEWORK = 'DjongJS';
const SITE_BASE = 'https://sahabatservice.github.io/DjongJS';
const REPO_URL = 'https://github.com/sahabatservice/DjongJS';
const ECOSYSTEM = [
  { name: 'DjongJS', repo: 'DjongJS', stack: 'Node.js 22+ & Signals' },
  { name: 'DjongPY', repo: 'DjongPY', stack: 'Python 3.11+ & ASGI 3.0' },
  { name: 'DjongPHP', repo: 'DjongPHP', stack: 'PHP 8.1+ & 0 Composer' },
  { name: 'DjongNET', repo: 'DjongNET', stack: '.NET 9 & 0 NuGet' },
  { name: 'DjongGO', repo: 'DjongGO', stack: 'Go & Single Binary' },
  { name: 'DjongRS', repo: 'DjongRS', stack: 'Rust & Pure std' },
];

/**
 * Returns the live GitHub Pages URL for a Djong ecosystem framework in the requested language.
 *
 * @param {string} repo
 * @param {boolean} isId
 * @returns {string}
 */
function ecosystemUrl(repo, isId) {
  return `https://sahabatservice.github.io/${repo}/${isId ? 'id/' : ''}`;
}

/**
 * Generates a URL-safe anchor slug from heading text.
 *
 * @param {string} text
 * @returns {string}
 */
function slugifyHeading(text) {
  return String(text)
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-');
}

/**
 * Rewrites relative `.md` links to `.html` so intra-doc links work on GitHub Pages.
 * Rejects dangerous protocols such as `javascript:`.
 *
 * @param {string} href
 * @returns {string}
 */
function normalizeHref(href) {
  const trimmed = String(href || '').trim();
  if (/^(javascript|data|vbscript):/i.test(trimmed)) return '#';
  if (/^https?:\/\//i.test(trimmed) || trimmed.startsWith('#')) return trimmed;
  return trimmed.replace(/\.md(#.*)?$/i, '.html$1');
}

/**
 * Renders inline Markdown syntax (code spans, links, bold, italic) on already-escaped HTML text.
 * Inline code spans are extracted first so symbols inside backticks are never altered.
 *
 * @param {string} escapedText
 * @returns {string}
 */
function renderInline(escapedText) {
  const codeTokens = [];
  let text = escapedText.replace(/`([^`]+)`/g, (_, code) => {
    const idx = codeTokens.length;
    codeTokens.push(`<code>${code}</code>`);
    return `@@CODE_${idx}@@`;
  });

  // Links: [label](url)
  text = text.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, label, href) => {
    const safeHref = normalizeHref(href);
    const isExternal = /^https?:\/\//i.test(safeHref);
    const attrs = isExternal ? ' target="_blank" rel="noopener noreferrer"' : '';
    return `<a href="${safeHref}"${attrs}>${label}</a>`;
  });

  // Bold and italic
  text = text.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  text = text.replace(/(^|[\s(])\*([^*]+)\*(?=[\s).,;:!?]|$)/g, '$1<em>$2</em>');

  // Restore protected inline code spans
  codeTokens.forEach((snippet, i) => {
    text = text.replace(`@@CODE_${i}@@`, snippet);
  });
  return text;
}

/**
 * Splits a Markdown table row into trimmed cell strings.
 *
 * @param {string} line
 * @returns {string[]}
 */
function parseTableCells(line) {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => cell.trim());
}

/**
 * Checks whether a line is a GFM table separator row (e.g., `| --- | :---: |`).
 *
 * @param {string} line
 * @returns {boolean}
 */
function isTableSeparator(line) {
  const trimmed = line.trim();
  if (!trimmed.includes('|') || !trimmed.includes('-')) return false;
  const cells = parseTableCells(trimmed);
  return cells.length > 0 && cells.every((c) => /^:?-{3,}:?$/.test(c));
}

/**
 * Converts GitHub-Flavored Markdown into clean, XSS-safe semantic HTML.
 * Supports fenced code blocks, tables, headings, ordered/unordered lists,
 * blockquotes, horizontal rules, links, bold, italic, and inline code.
 *
 * @param {string} md
 * @returns {string}
 */
function renderMarkdown(md) {
  // Normalize Windows CRLF line endings
  const rawLines = String(md || '').replace(/\r\n/g, '\n').split('\n');
  const out = [];
  let i = 0;

  while (i < rawLines.length) {
    const line = rawLines[i];
    const trimmed = line.trim();

    // Skip blank lines cleanly (spacing is controlled via CSS, not <br />)
    if (!trimmed) {
      i += 1;
      continue;
    }

    // Fenced code blocks
    const fenceMatch = trimmed.match(/^```(\w*)$/);
    if (fenceMatch) {
      const lang = fenceMatch[1] || 'text';
      const codeLines = [];
      i += 1;
      while (i < rawLines.length && !rawLines[i].trim().startsWith('```')) {
        codeLines.push(rawLines[i]);
        i += 1;
      }
      if (i < rawLines.length) i += 1; // consume closing fence
      const escapedCode = escapeHtml(codeLines.join('\n'));
      out.push(
        `<div class="code-block">` +
          `<div class="code-head"><span>${escapeHtml(lang)}</span><button type="button" class="copy-btn" onclick="copyCode(this)">Copy</button></div>` +
          `<pre><code>${escapedCode}</code></pre>` +
        `</div>`
      );
      continue;
    }

    // Headings (h1 - h4)
    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const rawTitle = headingMatch[2].trim();
      const id = slugifyHeading(rawTitle);
      out.push(`<h${level} id="${id}">${renderInline(escapeHtml(rawTitle))}</h${level}>`);
      i += 1;
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      out.push('<hr />');
      i += 1;
      continue;
    }

    // GFM Table: header row followed by separator row
    if (trimmed.includes('|') && i + 1 < rawLines.length && isTableSeparator(rawLines[i + 1])) {
      const headers = parseTableCells(trimmed);
      i += 2; // skip header and separator
      const rows = [];
      while (i < rawLines.length && rawLines[i].trim().includes('|') && rawLines[i].trim() !== '') {
        rows.push(parseTableCells(rawLines[i]));
        i += 1;
      }
      const thead = `<thead><tr>${headers.map((h) => `<th>${renderInline(escapeHtml(h))}</th>`).join('')}</tr></thead>`;
      const tbody = `<tbody>${rows
        .map((r) => `<tr>${headers.map((_, idx) => `<td>${renderInline(escapeHtml(r[idx] || ''))}</td>`).join('')}</tr>`)
        .join('')}</tbody>`;
      out.push(`<div class="table-wrap"><table>${thead}${tbody}</table></div>`);
      continue;
    }

    // Blockquote
    if (trimmed.startsWith('>')) {
      const quoteLines = [];
      while (i < rawLines.length && rawLines[i].trim().startsWith('>')) {
        quoteLines.push(rawLines[i].trim().replace(/^>\s?/, ''));
        i += 1;
      }
      out.push(`<blockquote><p>${renderInline(escapeHtml(quoteLines.join(' ')))}</p></blockquote>`);
      continue;
    }

    // Unordered list
    if (/^[-*]\s+/.test(trimmed)) {
      const items = [];
      while (i < rawLines.length && /^[-*]\s+/.test(rawLines[i].trim())) {
        items.push(`<li>${renderInline(escapeHtml(rawLines[i].trim().replace(/^[-*]\s+/, '')))}</li>`);
        i += 1;
      }
      out.push(`<ul>${items.join('')}</ul>`);
      continue;
    }

    // Ordered list
    if (/^\d+\.\s+/.test(trimmed)) {
      const items = [];
      while (i < rawLines.length && /^\d+\.\s+/.test(rawLines[i].trim())) {
        items.push(`<li>${renderInline(escapeHtml(rawLines[i].trim().replace(/^\d+\.\s+/, '')))}</li>`);
        i += 1;
      }
      out.push(`<ol>${items.join('')}</ol>`);
      continue;
    }

    // Paragraph: collect contiguous plain text lines
    const paraLines = [];
    while (
      i < rawLines.length &&
      rawLines[i].trim() !== '' &&
      !/^(#{1,4}\s+|```|[-*]\s+|\d+\.\s+|>|(-{3,}|\*{3,}|_{3,})$)/.test(rawLines[i].trim()) &&
      !(rawLines[i].trim().includes('|') && i + 1 < rawLines.length && isTableSeparator(rawLines[i + 1]))
    ) {
      paraLines.push(rawLines[i].trim());
      i += 1;
    }
    out.push(`<p>${renderInline(escapeHtml(paraLines.join(' ')))}</p>`);
  }

  return out.join('\n');
}

/**
 * Extracts a concise plain-text description from Markdown content.
 *
 * @param {string} md
 * @param {string} fallback
 * @returns {string}
 */
function extractDescription(md, fallback) {
  const lines = String(md || '').replace(/\r\n/g, '\n').split('\n');
  let inFence = false;
  const parts = [];
  for (const raw of lines) {
    const t = raw.trim();
    if (t.startsWith('```')) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    if (!t) {
      if (parts.length > 0) break;
      continue;
    }
    if (/^(#{1,6}\s|>|[-*]\s|\d+\.\s|\||---|\*\*\*|___|\*\*Languages:|\*\*Bahasa:)/.test(t)) {
      if (parts.length > 0) break;
      continue;
    }
    parts.push(t);
  }
  const plain = parts
    .join(' ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
  const text = plain || fallback;
  return text.length > 160 ? `${text.slice(0, 157).trimEnd()}...` : text;
}

/**
 * Builds SEO, Open Graph, Twitter Card, hreflang, and JSON-LD tags for `<head>`.
 *
 * @param {{ title: string, description: string, lang: string, pagePath: string, enPath: string, idPath: string }} opts
 * @returns {string}
 */
function buildSeoHead({ title, description, lang, pagePath, enPath, idPath }) {
  const fullTitle = `${title} — DjongJS`;
  const canonicalUrl = `${SITE_BASE}/${pagePath}`;
  const enUrl = `${SITE_BASE}/${enPath}`;
  const idUrl = `${SITE_BASE}/${idPath}`;
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'SoftwareApplication',
        name: 'DjongJS',
        applicationCategory: 'DeveloperApplication',
        operatingSystem: 'Cross-platform',
        url: `${SITE_BASE}/`,
        codeRepository: REPO_URL,
        license: 'https://opensource.org/licenses/MIT',
        softwareVersion: '0.3.0',
        programmingLanguage: 'JavaScript',
        description: 'Zero-dependency Node.js 22+ full-stack JavaScript framework with reactive Signals, SSR, Zero-API RPC, and offline-first support.',
      },
      {
        '@type': 'TechArticle',
        headline: fullTitle,
        description,
        url: canonicalUrl,
        inLanguage: lang,
        isPartOf: {
          '@type': 'WebSite',
          name: 'DjongJS Documentation',
          url: `${SITE_BASE}/`,
        },
        about: {
          '@type': 'SoftwareApplication',
          name: 'DjongJS',
        },
      },
    ],
  };
  const jsonLdScript = JSON.stringify(jsonLd).replace(/</g, '\\u003c');
  return [
    `  <meta name="description" content="${escapeHtml(description)}" />`,
    `  <link rel="canonical" href="${escapeHtml(canonicalUrl)}" />`,
    `  <link rel="alternate" hreflang="en" href="${escapeHtml(enUrl)}" />`,
    `  <link rel="alternate" hreflang="id" href="${escapeHtml(idUrl)}" />`,
    `  <link rel="alternate" hreflang="x-default" href="${escapeHtml(enUrl)}" />`,
    `  <meta property="og:type" content="article" />`,
    `  <meta property="og:title" content="${escapeHtml(fullTitle)}" />`,
    `  <meta property="og:description" content="${escapeHtml(description)}" />`,
    `  <meta property="og:url" content="${escapeHtml(canonicalUrl)}" />`,
    `  <meta property="og:site_name" content="DjongJS" />`,
    `  <meta name="twitter:card" content="summary" />`,
    `  <meta name="twitter:title" content="${escapeHtml(fullTitle)}" />`,
    `  <meta name="twitter:description" content="${escapeHtml(description)}" />`,
    `  <script type="application/ld+json">${jsonLdScript}</script>`,
  ].join('\n');
}

/**
 * Wraps rendered documentation HTML in the shared sidebar/topbar page layout.
 * Uses `rootPrefix` (`./` or `../`) so root English pages and `id/` pages share assets.
 *
 * @param {{ title: string, description: string, lang: string, activeSlug: string, bodyHtml: string, rootPrefix: string }} opts
 * @returns {string}
 */
function pageShell({ title, description, lang, activeSlug, bodyHtml, rootPrefix }) {
  const isId = lang === 'id';
  const nav = DOCS.map((d) => {
    const href = `${rootPrefix}${isId ? 'id/' : ''}${d.slug}.html`;
    const label = isId ? d.titleId : d.title;
    return `<li><a href="${href}" class="${d.slug === activeSlug ? 'active' : ''}">${escapeHtml(label)}</a></li>`;
  }).join('');

  // Compute previous/next page links for seamless sequential reading
  const activeIdx = DOCS.findIndex((d) => d.slug === activeSlug);
  const prevDoc = activeIdx > 0 ? DOCS[activeIdx - 1] : null;
  const nextDoc = activeIdx >= 0 && activeIdx < DOCS.length - 1 ? DOCS[activeIdx + 1] : null;
  const prevHref = prevDoc ? `${rootPrefix}${isId ? 'id/' : ''}${prevDoc.slug}.html` : '';
  const nextHref = nextDoc ? `${rootPrefix}${isId ? 'id/' : ''}${nextDoc.slug}.html` : '';

  const pagerHtml = `<nav class="pager" aria-label="Page navigation">
    ${prevDoc ? `<a class="pager-card" href="${prevHref}"><span class="pager-label">${isId ? 'Sebelumnya' : 'Previous'}</span><span class="pager-title">${escapeHtml(isId ? prevDoc.titleId : prevDoc.title)}</span></a>` : '<span></span>'}
    ${nextDoc ? `<a class="pager-card pager-next" href="${nextHref}"><span class="pager-label">${isId ? 'Selanjutnya' : 'Next'}</span><span class="pager-title">${escapeHtml(isId ? nextDoc.titleId : nextDoc.title)}</span></a>` : '<span></span>'}
  </nav>`;

  const ecoSwitcherHtml = `<div class="eco-switcher">
    <div class="nav-label">${isId ? 'Ekosistem Djong' : 'Djong Ecosystem'}</div>
    <div class="eco-pills">${ECOSYSTEM.map((item) => {
      const isCurrent = item.name === CURRENT_FRAMEWORK;
      const href = ecosystemUrl(item.repo, isId);
      const attrs = isCurrent ? ' class="eco-pill active" aria-current="page"' : ' class="eco-pill" target="_blank" rel="noopener noreferrer"';
      return `<a href="${href}"${attrs}>${escapeHtml(item.name)}</a>`;
    }).join('')}</div>
  </div>`;

  const ecoHeading = isId ? 'Ekosistem Djong — Bahasa Lain' : 'Djong Ecosystem — Other Languages';
  const ecoCardsHtml = ECOSYSTEM.filter((item) => item.name !== CURRENT_FRAMEWORK)
    .map((item) => {
      const href = ecosystemUrl(item.repo, isId);
      return `<a class="eco-card" href="${href}" target="_blank" rel="noopener noreferrer"><span class="eco-card-name">${escapeHtml(item.name)}</span><span class="eco-card-stack">${escapeHtml(item.stack)}</span></a>`;
    })
    .join('');

  const ecoGridHtml = `<section class="eco-section" aria-label="${escapeHtml(ecoHeading)}">
    <h2 class="eco-heading">${escapeHtml(ecoHeading)}</h2>
    <div class="eco-grid">${ecoCardsHtml}</div>
  </section>`;

  const enHref = `${rootPrefix}${activeSlug}.html`;
  const idHref = `${rootPrefix}id/${activeSlug}.html`;
  const seoHead = buildSeoHead({
    title,
    description: description || `${title} documentation for DjongJS, a zero-dependency Node.js 22+ full-stack framework.`,
    lang,
    pagePath: `${isId ? 'id/' : ''}${activeSlug}.html`,
    enPath: `${activeSlug}.html`,
    idPath: `id/${activeSlug}.html`,
  });

  return `<!doctype html>
<html lang="${lang}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <link rel="icon" type="image/svg+xml" href="${rootPrefix}assets/favicon.svg" />
  <title>${escapeHtml(title)} — DjongJS</title>
${seoHead}
  <style>
    :root {
      --bg: #0b1120;
      --surface: #0f172a;
      --surface-2: #111827;
      --border: #1e293b;
      --text: #e2e8f0;
      --muted: #94a3b8;
      --heading: #f8fafc;
      --accent: #38bdf8;
      --accent-soft: rgba(56, 189, 248, 0.12);
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif;
      background: var(--bg);
      color: var(--text);
      display: grid;
      grid-template-columns: 276px minmax(0, 1fr);
      min-height: 100vh;
      line-height: 1.65;
    }
    aside {
      position: sticky;
      top: 0;
      height: 100vh;
      overflow-y: auto;
      background: var(--surface);
      border-right: 1px solid var(--border);
      padding: 22px 18px;
      display: flex;
      flex-direction: column;
    }
    .brand {
      display: block;
      padding: 4px 4px 18px;
      margin-bottom: 14px;
      border-bottom: 1px solid var(--border);
    }
    .brand img {
      display: block;
      width: 220px;
      max-width: 100%;
      height: auto;
    }
    .nav-label {
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: #64748b;
      padding: 0 10px 8px;
    }
    aside ul { list-style: none; padding: 0; margin: 0; }
    aside li { margin: 2px 0; }
    aside li a {
      display: block;
      padding: 8px 12px;
      border-radius: 8px;
      color: var(--muted);
      text-decoration: none;
      font-size: 14px;
      transition: background 0.15s, color 0.15s;
    }
    aside li a:hover {
      background: rgba(148, 163, 184, 0.08);
      color: var(--heading);
    }
    aside li a.active {
      background: var(--accent-soft);
      color: var(--accent);
      font-weight: 600;
    }
    .sidebar-footer {
      margin-top: auto;
      padding-top: 16px;
      border-top: 1px solid var(--border);
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .sidebar-footer a {
      color: var(--muted);
      text-decoration: none;
      font-size: 13px;
      padding: 6px 10px;
      border-radius: 6px;
    }
    .sidebar-footer a:hover { color: var(--accent); background: rgba(148, 163, 184, 0.08); }
    main {
      padding: 24px 48px 64px;
      max-width: 960px;
      width: 100%;
    }
    .topbar {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 16px;
      flex-wrap: wrap;
      padding-bottom: 16px;
      margin-bottom: 28px;
      border-bottom: 1px solid var(--border);
    }
    .topbar-title {
      font-size: 13px;
      color: var(--muted);
      font-weight: 600;
    }
    .topbar-actions {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }
    .pill {
      display: inline-flex;
      align-items: center;
      padding: 6px 12px;
      border-radius: 999px;
      font-size: 13px;
      font-weight: 500;
      text-decoration: none;
      color: var(--muted);
      border: 1px solid var(--border);
      background: var(--surface);
    }
    .pill:hover { color: var(--heading); border-color: #334155; }
    .pill.active { color: var(--accent); border-color: rgba(56, 189, 248, 0.45); background: var(--accent-soft); }
    .pill.primary {
      background: #0284c7;
      border-color: #0284c7;
      color: #f8fafc;
      font-weight: 600;
    }
    .pill.primary:hover { background: #0369a1; border-color: #0369a1; }
    article h1 {
      font-size: 32px;
      line-height: 1.25;
      color: var(--heading);
      margin: 0 0 16px;
      letter-spacing: -0.02em;
    }
    article h2 {
      font-size: 22px;
      line-height: 1.3;
      color: var(--heading);
      margin: 34px 0 12px;
      padding-bottom: 8px;
      border-bottom: 1px solid var(--border);
    }
    article h3 {
      font-size: 17px;
      color: var(--heading);
      margin: 24px 0 8px;
    }
    article h4 {
      font-size: 15px;
      color: var(--heading);
      margin: 18px 0 6px;
    }
    article p { margin: 0 0 14px; color: #cbd5e1; }
    article a { color: var(--accent); text-decoration: none; }
    article a:hover { text-decoration: underline; }
    article ul, article ol { margin: 0 0 16px; padding-left: 22px; color: #cbd5e1; }
    article li { margin: 6px 0; }
    article hr { border: none; border-top: 1px solid var(--border); margin: 28px 0; }
    article blockquote {
      margin: 16px 0;
      padding: 12px 16px;
      border-left: 3px solid var(--accent);
      background: var(--surface);
      border-radius: 0 8px 8px 0;
    }
    article blockquote p { margin: 0; color: #cbd5e1; }
    code {
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      background: #1e293b;
      color: #7dd3fc;
      padding: 2px 6px;
      border-radius: 5px;
      font-size: 13px;
    }
    .code-block {
      margin: 16px 0 20px;
      border: 1px solid var(--border);
      border-radius: 10px;
      overflow: hidden;
      background: var(--surface-2);
    }
    .code-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 7px 14px;
      background: var(--surface);
      border-bottom: 1px solid var(--border);
      font-size: 12px;
      color: var(--muted);
      text-transform: lowercase;
    }
    .copy-btn {
      background: transparent;
      border: 1px solid #334155;
      color: var(--muted);
      border-radius: 6px;
      padding: 2px 8px;
      font-size: 11px;
      cursor: pointer;
    }
    .copy-btn:hover { color: var(--heading); border-color: var(--accent); }
    pre {
      margin: 0;
      padding: 16px;
      overflow-x: auto;
      font-size: 13.5px;
      line-height: 1.55;
    }
    pre code {
      background: none;
      color: #e2e8f0;
      padding: 0;
      font-size: 13.5px;
    }
    .table-wrap {
      width: 100%;
      overflow-x: auto;
      margin: 16px 0 22px;
      border: 1px solid var(--border);
      border-radius: 10px;
      background: var(--surface);
    }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 14px;
      text-align: left;
    }
    th {
      background: #131f33;
      color: var(--heading);
      font-weight: 600;
      padding: 11px 14px;
      border-bottom: 1px solid var(--border);
      white-space: nowrap;
    }
    td {
      padding: 10px 14px;
      border-bottom: 1px solid var(--border);
      color: #cbd5e1;
      vertical-align: top;
    }
    tbody tr:last-child td { border-bottom: none; }
    tbody tr:hover { background: rgba(56, 189, 248, 0.04); }
    .pager {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 14px;
      margin-top: 40px;
      padding-top: 24px;
      border-top: 1px solid var(--border);
    }
    .pager-card {
      display: flex;
      flex-direction: column;
      padding: 14px 16px;
      border: 1px solid var(--border);
      border-radius: 10px;
      background: var(--surface);
      text-decoration: none;
    }
    .pager-card:hover { border-color: var(--accent); }
    .pager-next { text-align: right; }
    .pager-label { font-size: 12px; color: var(--muted); margin-bottom: 4px; }
    .pager-title { font-size: 15px; font-weight: 600; color: var(--accent); }
    .eco-switcher {
      margin-top: 18px;
      padding-top: 14px;
      border-top: 1px solid var(--border);
    }
    .eco-pills {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      padding: 0 6px;
    }
    .eco-pill {
      display: inline-flex;
      align-items: center;
      padding: 4px 9px;
      border-radius: 999px;
      font-size: 12px;
      font-weight: 500;
      text-decoration: none;
      color: var(--muted);
      border: 1px solid var(--border);
      background: var(--bg);
      transition: border-color 0.15s, color 0.15s, background 0.15s;
    }
    .eco-pill:hover {
      color: var(--heading);
      border-color: #334155;
    }
    .eco-pill.active {
      color: var(--accent);
      border-color: rgba(56, 189, 248, 0.45);
      background: var(--accent-soft);
      font-weight: 600;
    }
    .eco-section {
      margin-top: 32px;
      padding-top: 24px;
      border-top: 1px solid var(--border);
    }
    .eco-heading {
      margin: 0 0 14px;
      font-size: 15px;
      font-weight: 600;
      color: var(--heading);
    }
    .eco-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
      gap: 10px;
    }
    .eco-card {
      display: flex;
      flex-direction: column;
      gap: 4px;
      padding: 12px 14px;
      border: 1px solid var(--border);
      border-radius: 10px;
      background: var(--surface);
      text-decoration: none;
      transition: border-color 0.15s, background 0.15s;
    }
    .eco-card:hover {
      border-color: var(--accent);
      background: rgba(56, 189, 248, 0.05);
    }
    .eco-card-name {
      font-size: 14px;
      font-weight: 600;
      color: var(--accent);
    }
    .eco-card-stack {
      font-size: 12px;
      color: var(--muted);
      line-height: 1.4;
    }
    @media (max-width: 860px) {
      body { grid-template-columns: 1fr; }
      aside { position: static; height: auto; border-right: none; border-bottom: 1px solid var(--border); }
      main { padding: 20px 18px 48px; }
      .pager { grid-template-columns: 1fr; }
    }
  </style>
</head>
<body>
  <aside>
    <a class="brand" href="${rootPrefix}${isId ? 'id/' : ''}index.html">
      <img src="${rootPrefix}assets/djongjs-logo-dark.svg" alt="DjongJS" />
    </a>
    <div class="nav-label">${isId ? 'Dokumentasi' : 'Documentation'}</div>
    <ul>${nav}</ul>
    ${ecoSwitcherHtml}
    <div class="sidebar-footer">
      <a href="${rootPrefix}playground.html">Live Playground</a>
      <a href="https://github.com/sahabatservice/DjongJS" target="_blank" rel="noopener noreferrer">GitHub Repository</a>
    </div>
  </aside>
  <main>
    <div class="topbar">
      <div class="topbar-title">DjongJS v0.3.0 / ${escapeHtml(title)}</div>
      <div class="topbar-actions">
        <a class="pill${!isId ? ' active' : ''}" href="${enHref}">English</a>
        <a class="pill${isId ? ' active' : ''}" href="${idHref}">Bahasa Indonesia</a>
        <a class="pill primary" href="${rootPrefix}playground.html">Live Playground</a>
      </div>
    </div>
    <article>${bodyHtml}</article>
    ${pagerHtml}
    ${ecoGridHtml}
  </main>
  <script>
    function copyCode(btn) {
      var code = btn.closest('.code-block').querySelector('code').innerText;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(code).then(function () {
          btn.textContent = 'Copied';
          setTimeout(function () { btn.textContent = 'Copy'; }, 1500);
        });
      }
    }
  </script>
</body>
</html>`;
}

// Clean and recreate the static output directory so stale pages are removed
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(path.join(OUT, 'id'), { recursive: true });
fs.mkdirSync(path.join(OUT, 'assets'), { recursive: true });

fs.copyFileSync(path.join(ROOT, 'assets', 'djongjs-logo.svg'), path.join(OUT, 'assets', 'djongjs-logo.svg'));
fs.copyFileSync(path.join(ROOT, 'assets', 'djongjs-logo-dark.svg'), path.join(OUT, 'assets', 'djongjs-logo-dark.svg'));
fs.copyFileSync(path.join(ROOT, 'assets', 'favicon.svg'), path.join(OUT, 'assets', 'favicon.svg'));

// Build both English (root) and Indonesian (id/) static HTML documentation pages
for (const doc of DOCS) {
  const enMd = fs.readFileSync(path.join(ROOT, 'docs', `${doc.slug}.md`), 'utf8');
  const idMd = fs.readFileSync(path.join(ROOT, 'docs', 'id', `${doc.slug}.md`), 'utf8');

  fs.writeFileSync(
    path.join(OUT, `${doc.slug}.html`),
    pageShell({
      title: doc.title,
      description: extractDescription(enMd, `${doc.title} — DjongJS zero-dependency Node.js 22+ framework documentation.`),
      lang: 'en',
      activeSlug: doc.slug,
      bodyHtml: renderMarkdown(enMd),
      rootPrefix: './',
    })
  );
  fs.writeFileSync(
    path.join(OUT, 'id', `${doc.slug}.html`),
    pageShell({
      title: doc.titleId,
      description: extractDescription(idMd, `${doc.titleId} — Dokumentasi DjongJS, framework Node.js 22+ tanpa dependensi.`),
      lang: 'id',
      activeSlug: doc.slug,
      bodyHtml: renderMarkdown(idMd),
      rootPrefix: '../',
    })
  );
}

// index.html defaults to getting-started in both root (EN) and id/ (ID)
fs.copyFileSync(path.join(OUT, 'getting-started.html'), path.join(OUT, 'index.html'));
fs.copyFileSync(path.join(OUT, 'id', 'getting-started.html'), path.join(OUT, 'id', 'index.html'));
fs.writeFileSync(path.join(OUT, 'playground.html'), renderPlayground({ homeHref: './index.html', faviconHref: './assets/favicon.svg' }));

// Emit GEO / SEO discovery artifacts: robots.txt, sitemap.xml, llms.txt
const robotsTxt = [
  'User-agent: *',
  'Allow: /',
  '',
  'User-agent: GPTBot',
  'Allow: /',
  '',
  'User-agent: OAI-SearchBot',
  'Allow: /',
  '',
  'User-agent: ClaudeBot',
  'Allow: /',
  '',
  'User-agent: PerplexityBot',
  'Allow: /',
  '',
  'User-agent: Google-Extended',
  'Allow: /',
  '',
  `Sitemap: ${SITE_BASE}/sitemap.xml`,
  '',
].join('\n');
fs.writeFileSync(path.join(OUT, 'robots.txt'), robotsTxt);

const sitemapUrls = [
  `${SITE_BASE}/`,
  `${SITE_BASE}/id/`,
  ...DOCS.map((d) => `${SITE_BASE}/${d.slug}.html`),
  ...DOCS.map((d) => `${SITE_BASE}/id/${d.slug}.html`),
  `${SITE_BASE}/playground.html`,
];
const sitemapXml = [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
  ...sitemapUrls.map((u) => `  <url><loc>${escapeHtml(u)}</loc></url>`),
  '</urlset>',
  '',
].join('\n');
fs.writeFileSync(path.join(OUT, 'sitemap.xml'), sitemapXml);

const llmsTxt = [
  '# DjongJS',
  '',
  '> Zero-dependency full-stack JavaScript framework for Node.js 22+ with reactive Signals, SSR, Zero-API RPC, offline-first support, and 20-year longevity architecture.',
  '',
  '- Dependencies: 0 third-party npm dependencies (pure Node.js 22+ standard library)',
  `- Website: ${SITE_BASE}/`,
  `- Repository: ${REPO_URL}`,
  '- Ecosystem Hub: https://sahabatservice.github.io/',
  '',
  '## Core Capabilities',
  '',
  '- Reactive Signals (`signal`, `computed`, `effect`) and Server-Side Rendering (SSR)',
  '- File-based routing and Zero-API RPC with automatic client bindings',
  '- Offline-first caching and client synchronization primitives',
  '- Built-in backend batteries: authentication, sessions, SQLite/storage, validation, rate limiting, security headers',
  '- Plugin system and clean modular architecture designed for 20-year maintainability',
  '',
  '## Documentation (English)',
  '',
  ...DOCS.map((d) => `- [${d.title}](${SITE_BASE}/${d.slug}.html)`),
  `- [Live Playground](${SITE_BASE}/playground.html)`,
  '',
  '## Documentation (Bahasa Indonesia)',
  '',
  ...DOCS.map((d) => `- [${d.titleId}](${SITE_BASE}/id/${d.slug}.html)`),
  '',
  '## Djong Ecosystem',
  '',
  '- [Djong Ecosystem Hub](https://sahabatservice.github.io/)',
  ...ECOSYSTEM.map((item) => `- [${item.name}](https://sahabatservice.github.io/${item.repo}/): ${item.stack}`),
  '',
].join('\n');
fs.writeFileSync(path.join(OUT, 'llms.txt'), llmsTxt);

console.log(`[DjongJS] Static GitHub Pages site built in ${OUT}`);
