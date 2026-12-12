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
  { slug: 'getting-started', title: 'Getting Started' },
  { slug: 'routing-and-rpc', title: 'Routing & RPC' },
  { slug: 'ui-and-offline', title: 'Reactive UI & Offline' },
  { slug: 'batteries-backend', title: 'Batteries Backend' },
  { slug: 'security-and-longevity', title: 'Security & 20-Year Longevity' },
  { slug: 'plugins-and-extending', title: 'Plugins & Extending' },
  { slug: 'api-reference', title: 'API Reference' },
  { slug: 'deployment', title: 'Deployment' },
  { slug: 'migration-guides', title: 'Migration Guides' },
  { slug: 'architecture', title: 'Architecture' },
];

/**
 * Converts a subset of Markdown into HTML after escaping raw HTML tags.
 * Fenced code blocks are temporarily replaced with tokens so inline formatting
 * rules do not alter code block contents.
 *
 * @param {string} md
 * @returns {string}
 */
function renderMarkdown(md) {
  const blocks = [];
  // Escape HTML first to prevent raw HTML injection, then extract fenced code blocks before line parsing
  const escaped = escapeHtml(md).replace(/```(\w*)\n([\s\S]*?)```/g, (_, _lang, code) => {
    const idx = blocks.length;
    blocks.push(`<pre><code>${code}</code></pre>`);
    return `@@BLOCK_${idx}@@`;
  });

  const lines = escaped.split('\n').map((line) => {
    if (line.startsWith('@@BLOCK_')) return line;
    if (line.startsWith('### ')) return `<h3>${line.slice(4)}</h3>`;
    if (line.startsWith('## ')) return `<h2>${line.slice(3)}</h2>`;
    if (line.startsWith('# ')) return `<h1>${line.slice(2)}</h1>`;
    if (line.startsWith('- ')) return `<li>${line.slice(2)}</li>`;
    if (line.trim() === '---') return '<hr />';
    if (!line.trim()) return '<br />';
    return `<p>${line}</p>`;
  });

  let html = lines
    .join('\n')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');

  // Restore fenced code blocks after inline markdown substitutions are done
  blocks.forEach((b, i) => {
    html = html.replace(`@@BLOCK_${i}@@`, b);
  });
  return html;
}

/**
 * Wraps rendered documentation HTML in the shared sidebar/topbar page layout.
 * Uses `rootPrefix` (`./` or `../`) so root English pages and `id/` pages share assets.
 *
 * @param {{ title: string, lang: string, activeSlug: string, bodyHtml: string, rootPrefix: string }} opts
 * @returns {string}
 */
function pageShell({ title, lang, activeSlug, bodyHtml, rootPrefix }) {
  const nav = DOCS.map((d) => {
    const href = `${rootPrefix}${lang === 'id' ? 'id/' : ''}${d.slug}.html`;
    return `<li><a href="${href}" class="${d.slug === activeSlug ? 'active' : ''}">${d.title}</a></li>`;
  }).join('');

  const enHref = `${rootPrefix}${activeSlug}.html`;
  const idHref = `${rootPrefix}id/${activeSlug}.html`;

  return `<!doctype html>
<html lang="${lang}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <link rel="icon" type="image/svg+xml" href="${rootPrefix}assets/favicon.svg" />
  <title>${escapeHtml(title)} — DjongJS</title>
  <style>
    body { margin: 0; font-family: system-ui, -apple-system, sans-serif; background: #0b1120; color: #e2e8f0; display: grid; grid-template-columns: 260px 1fr; min-height: 100vh; }
    aside { background: #111827; border-right: 1px solid #1f2937; padding: 20px; }
    aside img { max-width: 180px; margin-bottom: 16px; }
    aside ul { list-style: none; padding: 0; margin: 0; }
    aside li { margin: 8px 0; }
    aside a { color: #94a3b8; text-decoration: none; font-size: 14px; }
    aside a.active, aside a:hover { color: #38bdf8; font-weight: 600; }
    main { padding: 32px; max-width: 860px; }
    .topbar { display: flex; justify-content: space-between; align-items: center; padding-bottom: 14px; margin-bottom: 24px; border-bottom: 1px solid #1f2937; }
    .topbar a { color: #38bdf8; text-decoration: none; margin-left: 14px; font-size: 14px; }
    pre { background: #111827; border: 1px solid #1f2937; padding: 16px; border-radius: 10px; white-space: pre-wrap; overflow-x: auto; font-size: 13.5px; line-height: 1.5; }
    code { background: #1e293b; padding: 2px 6px; border-radius: 4px; font-size: 13px; }
    pre code { background: none; padding: 0; }
    h1, h2, h3 { color: #f8fafc; margin-top: 22px; }
    hr { border: none; border-top: 1px solid #1f2937; margin: 20px 0; }
    @media (max-width: 768px) { body { grid-template-columns: 1fr; } }
  </style>
</head>
<body>
  <aside>
    <a href="${rootPrefix}index.html"><img src="${rootPrefix}assets/djongjs-logo.svg" alt="DjongJS" /></a>
    <ul>${nav}</ul>
  </aside>
  <main>
    <div class="topbar">
      <strong>DjongJS Documentation</strong>
      <div>
        <a href="${rootPrefix}playground.html">Live Playground</a>
        <a href="${enHref}">English</a>
        <a href="${idHref}">Bahasa Indonesia</a>
      </div>
    </div>
    <article>${bodyHtml}</article>
  </main>
</body>
</html>`;
}

// Clean and recreate the static output directory so stale pages are removed
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(path.join(OUT, 'id'), { recursive: true });
fs.mkdirSync(path.join(OUT, 'assets'), { recursive: true });

fs.copyFileSync(path.join(ROOT, 'assets', 'djongjs-logo.svg'), path.join(OUT, 'assets', 'djongjs-logo.svg'));
fs.copyFileSync(path.join(ROOT, 'assets', 'favicon.svg'), path.join(OUT, 'assets', 'favicon.svg'));

// Build both English (root) and Indonesian (id/) static HTML documentation pages
for (const doc of DOCS) {
  const enMd = fs.readFileSync(path.join(ROOT, 'docs', `${doc.slug}.md`), 'utf8');
  const idMd = fs.readFileSync(path.join(ROOT, 'docs', 'id', `${doc.slug}.md`), 'utf8');

  fs.writeFileSync(
    path.join(OUT, `${doc.slug}.html`),
    pageShell({ title: doc.title, lang: 'en', activeSlug: doc.slug, bodyHtml: renderMarkdown(enMd), rootPrefix: './' })
  );
  fs.writeFileSync(
    path.join(OUT, 'id', `${doc.slug}.html`),
    pageShell({ title: doc.title, lang: 'id', activeSlug: doc.slug, bodyHtml: renderMarkdown(idMd), rootPrefix: '../' })
  );
}

// index.html defaults to getting-started
fs.copyFileSync(path.join(OUT, 'getting-started.html'), path.join(OUT, 'index.html'));
fs.writeFileSync(path.join(OUT, 'playground.html'), renderPlayground({ homeHref: './index.html', faviconHref: './assets/favicon.svg' }));
console.log(`[DjongJS] Static GitHub Pages site built in ${OUT}`);
