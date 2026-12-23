import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { escapeHtml } from '../ui/ssr.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CLIENT_PATH = path.resolve(__dirname, '../ui/client.js');

/**
 * Generates a self-contained, zero-dependency Live In-Browser DjongJS Playground.
 * Runs user code inside a sandboxed iframe with DjongJS signals, h(), mount(), and createStore().
 *
 * @param {{ homeHref?: string, faviconHref?: string }} [options] - Optional header link and favicon URLs.
 * @returns {string} Self-contained HTML document for the interactive playground.
 */
function sanitizeHref(href, fallback) {
  const val = String(href ?? '').trim();
  if (!val || /^(?:javascript|vbscript|data):/i.test(val)) return fallback;
  return val;
}

export function renderPlayground({ homeHref = './index.html', faviconHref = './assets/favicon.svg' } = {}) {
  const safeHomeHref = sanitizeHref(homeHref, './index.html');
  const safeFaviconHref = sanitizeHref(faviconHref, './assets/favicon.svg');
  // Escape closing script tags so inline client source cannot prematurely terminate the outer <script> block.
  const clientSource = fs.readFileSync(CLIENT_PATH, 'utf8').replace(/<\/script>/gi, '<\\/script>');

  const presets = {
    counter: `// Reactive Counter using DjongJS signal() + h() + mount()
const count = signal(0);
const doubled = computed(() => count.value * 2);

function App() {
  return h('div', { style: 'font-family:system-ui;padding:16px;color:#e2e8f0' },
    h('h2', null, 'DjongJS Live Counter'),
    h('p', null, 'Count: ', () => count.value, ' | Doubled: ', () => doubled.value),
    h('button', {
      onClick: () => { count.value += 1; console.log('Count:', count.value); },
      style: 'padding:8px 14px;border:none;border-radius:6px;background:#38bdf8;color:#0f172a;font-weight:700;cursor:pointer'
    }, 'Increment +1')
  );
}

mount(App, document.getElementById('preview'));`,
    store: `// Global Store + Effects without Virtual DOM
const store = createStore({ theme: 'dark', clicks: 0 });

effect(() => {
  console.log('Store updated -> clicks:', store.state.clicks);
});

function Panel() {
  return h('div', { style: 'font-family:system-ui;padding:16px;color:#e2e8f0' },
    h('h2', null, 'Reactive Store'),
    h('p', null, 'Clicks: ', () => store.state.clicks),
    h('button', {
      onClick: () => store.set((s) => ({ clicks: s.clicks + 1 })),
      style: 'padding:8px 14px;border:none;border-radius:6px;background:#38bdf8;color:#0f172a;font-weight:700;cursor:pointer'
    }, 'Update Store')
  );
}

mount(Panel, document.getElementById('preview'));`,
  };

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <link rel="icon" type="image/svg+xml" href="${escapeHtml(safeFaviconHref)}" />
  <title>DjongJS Live Playground</title>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; font-family: system-ui, sans-serif; background: #090d16; color: #e2e8f0; display: flex; flex-direction: column; height: 100vh; }
    header { display: flex; justify-content: space-between; align-items: center; padding: 12px 20px; background: #111827; border-bottom: 1px solid #1f2937; }
    header a { color: #38bdf8; text-decoration: none; font-size: 14px; margin-left: 14px; }
    .toolbar { display: flex; gap: 10px; align-items: center; }
    select, button { padding: 7px 12px; border-radius: 6px; border: 1px solid #334155; background: #1e293b; color: #f8fafc; cursor: pointer; font-size: 13px; }
    button.run { background: #38bdf8; color: #0f172a; border: none; font-weight: 700; }
    .panes { flex: 1; display: grid; grid-template-columns: 1fr 1fr; min-height: 0; }
    textarea { width: 100%; height: 100%; background: #0b1120; color: #e2e8f0; border: none; border-right: 1px solid #1f2937; padding: 16px; font-family: ui-monospace, monospace; font-size: 13.5px; line-height: 1.5; resize: none; outline: none; }
    .right { display: flex; flex-direction: column; min-height: 0; }
    iframe { flex: 1; width: 100%; border: none; background: #0f172a; }
    .console { height: 140px; background: #020617; border-top: 1px solid #1f2937; padding: 10px 14px; font-family: ui-monospace, monospace; font-size: 12.5px; overflow-y: auto; color: #94a3b8; }
    @media (max-width: 768px) { .panes { grid-template-columns: 1fr; grid-template-rows: 1fr 1fr; } }
  </style>
</head>
<body>
  <header>
    <div><strong>DjongJS Live Playground</strong><a href="${escapeHtml(safeHomeHref)}">Back to Docs</a></div>
    <div class="toolbar">
      <select id="preset">
        <option value="counter">Counter (signal + h + mount)</option>
        <option value="store">Global Store (createStore + effect)</option>
      </select>
      <button class="run" id="run-btn">Run Code</button>
    </div>
  </header>
  <div class="panes">
    <textarea id="editor" spellcheck="false"></textarea>
    <div class="right">
      <iframe id="sandbox" sandbox="allow-scripts"></iframe>
      <div class="console" id="console">Ready.</div>
    </div>
  </div>
  <script>
    const PRESETS = ${JSON.stringify(presets).replace(/</g, '\\u003c')};
    const CLIENT_CODE = ${JSON.stringify(clientSource).replace(/</g, '\\u003c')};
    const editor = document.getElementById('editor');
    const preset = document.getElementById('preset');
    const sandbox = document.getElementById('sandbox');
    const consoleEl = document.getElementById('console');

    function runCode() {
      consoleEl.textContent = '';
      const blobUrl = URL.createObjectURL(new Blob([CLIENT_CODE], { type: 'application/javascript' }));
      const userCode = editor.value.replace(/<\\/script/gi, '<\\\\/script');
      const docHtml = '<!doctype html><html><body style="margin:0;background:#0f172a"><div id="preview"></div><script type="module">' +
        'import { signal, computed, effect, createRoot, h, mount, createStore, createClientRouter, htmlEscape } from "' + blobUrl + '";' +
        'const log = (...args) => parent.postMessage({ type: "djong-log", text: args.map(String).join(" ") }, "*");' +
        'console.log = log; console.error = log;' +
        'try { ' + userCode + ' } catch (e) { log("Error:", e.message); }' +
        '<\\/script></body></html>';
      sandbox.srcdoc = docHtml;
    }

    window.addEventListener('message', (evt) => {
      if (evt.data && evt.data.type === 'djong-log') {
        const line = document.createElement('div');
        line.textContent = '> ' + evt.data.text;
        consoleEl.appendChild(line);
      }
    });

    preset.addEventListener('change', () => {
      editor.value = PRESETS[preset.value];
      runCode();
    });
    document.getElementById('run-btn').addEventListener('click', runCode);

    editor.value = PRESETS.counter;
    runCode();
  </script>
</body>
</html>`;
}
