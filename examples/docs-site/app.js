import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp, html, raw, escapeHtml, renderPlayground } from '../../src/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '../..');

/**
 * DjongJS documentation and showcase web application.
 * Serves localized markdown docs, an API explorer, metrics, and an interactive playground.
 */
export const app = createApp({ name: 'DjongJS Docs & Showcase' });
await app.useDefaults({ rateLimit: { max: 200 } });

// Explicit allowlist of documentation slugs used to prevent path traversal
const DOC_SLUGS = [
  'getting-started',
  'routing-and-rpc',
  'ui-and-offline',
  'batteries-backend',
  'security-and-longevity',
  'plugins-and-extending',
  'api-reference',
  'deployment',
  'migration-guides',
  'architecture',
];

function loadDocMarkdown(slug, lang = 'en') {
  // Restrict slug to known entries so query parameters cannot traverse outside docs/
  const safeSlug = DOC_SLUGS.includes(slug) ? slug : 'getting-started';
  const filePath =
    lang === 'id'
      ? path.join(ROOT_DIR, 'docs', 'id', `${safeSlug}.md`)
      : path.join(ROOT_DIR, 'docs', `${safeSlug}.md`);
  if (!fs.existsSync(filePath)) return null;
  return fs.readFileSync(filePath, 'utf8');
}

function renderSimpleMarkdown(md) {
  const blocks = [];
  // Escape HTML before markdown transforms to prevent XSS, and stash fenced code blocks
  // behind tokens so inline formatting rules do not alter code contents
  const escaped = escapeHtml(md).replace(/```(\w*)\n([\s\S]*?)```/g, (_, _lang, code) => {
    const idx = blocks.length;
    blocks.push(`<pre><code>${code}</code></pre>`);
    return `@@BLOCK_${idx}@@`;
  });

  const htmlLines = escaped.split('\n').map((line) => {
    if (line.startsWith('@@BLOCK_')) return line;
    if (line.startsWith('### ')) return `<h3>${line.slice(4)}</h3>`;
    if (line.startsWith('## ')) return `<h2>${line.slice(3)}</h2>`;
    if (line.startsWith('# ')) return `<h1>${line.slice(2)}</h1>`;
    if (line.startsWith('- ')) return `<li>${line.slice(2)}</li>`;
    if (line.trim() === '---') return '<hr />';
    if (!line.trim()) return '<br />';
    return `<p>${line}</p>`;
  });

  let out = htmlLines.join('\n')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');

  // Restore stashed fenced code blocks after inline formatting is complete
  blocks.forEach((b, i) => {
    out = out.replace(`@@BLOCK_${i}@@`, b);
  });
  return out;
}

app.get('/', (ctx) => {
  // Normalize language and document slug from query params with safe defaults
  const lang = ctx.query.lang === 'id' ? 'id' : 'en';
  const slug = ctx.query.doc || 'getting-started';
  const content = loadDocMarkdown(slug, lang) || 'Document not found.';

  const navLinks = DOC_SLUGS.map(
    (s) =>
      `<li><a href="/?doc=${s}&lang=${lang}" class="${s === slug ? 'active' : ''}">${s}</a></li>`
  ).join('');

  ctx.page({
    title: `DjongJS Docs — ${slug}`,
    head: `
      <style>
        body { margin: 0; font-family: system-ui, sans-serif; background: #0b1120; color: #e2e8f0; display: grid; grid-template-columns: 260px 1fr; min-height: 100vh; }
        aside { background: #111827; border-right: 1px solid #1f2937; padding: 20px; }
        aside h2 { margin-top: 0; font-size: 18px; color: #38bdf8; }
        aside ul { list-style: none; padding: 0; }
        aside li { margin: 6px 0; }
        aside a { color: #94a3b8; text-decoration: none; font-size: 14px; }
        aside a.active, aside a:hover { color: #f8fafc; font-weight: 600; }
        main { padding: 32px; max-width: 860px; }
        .topbar { display: flex; justify-content: space-between; align-items: center; margin-bottom: 20px; padding-bottom: 12px; border-bottom: 1px solid #1f2937; }
        .topbar a { color: #38bdf8; margin-left: 12px; text-decoration: none; font-size: 14px; }
        pre { background: #111827; border: 1px solid #1f2937; padding: 16px; border-radius: 10px; white-space: pre-wrap; line-height: 1.5; font-size: 13.5px; overflow-x: auto; }
        code { background: #1e293b; padding: 2px 6px; border-radius: 4px; font-size: 13px; }
        pre code { background: none; padding: 0; }
        h1, h2, h3 { color: #f8fafc; margin-top: 22px; }
        hr { border: none; border-top: 1px solid #1f2937; margin: 20px 0; }
        @media (max-width: 768px) { body { grid-template-columns: 1fr; } }
      </style>
    `,
    body: html`
      <aside>
        <h2>DjongJS Docs</h2>
        <ul>${raw(navLinks)}</ul>
      </aside>
      <main>
        <div class="topbar">
          <strong>docs/${lang === 'id' ? 'id/' : ''}${slug}.md</strong>
          <div>
            <a href="/playground">Live Playground</a>
            <a href="/?doc=${slug}&lang=en">English</a>
            <a href="/?doc=${slug}&lang=id">Bahasa Indonesia</a>
            <a href="/__djong/docs">API Explorer</a>
            <a href="/__djong/metrics">Metrics</a>
          </div>
        </div>
        <article>${raw(renderSimpleMarkdown(content))}</article>
      </main>
    `,
  });
});

// Skip mounting playground and binding a port during static inspection
if (process.env.DJONG_INSPECT_ONLY !== '1') {
  app.get('/playground', (ctx) => ctx.html(renderPlayground({ homeHref: '/', faviconHref: '/favicon.svg' })));
  const info = await app.listen(Number(process.env.PORT || 3000));
  console.log(`[DjongJS] Docs site running at ${info.url}`);
}
