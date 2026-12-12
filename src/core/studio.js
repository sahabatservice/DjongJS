import { renderPage, escapeHtml } from '../ui/ssr.js';

/**
 * Renders the built-in DjongJS Studio (/__djong/studio) — a unified live developer dashboard
 * for inspecting routes, RPC actions, queue/DLQ stats, plugins, databases, and memory.
 *
 * @param {object} app - DjongJS application instance.
 * @returns {string} Rendered HTML document for the Studio dashboard.
 */
export function renderStudio(app) {
  const mem = process.memoryUsage();
  const routes = app.router.list();
  const actions = [...app.actions.keys()];
  // Guard against lazy subsystems (`_jobs`, `_dbs`) that may not have been initialized yet.
  const crons = app._jobs ? app._jobs.listCrons() : [];
  const queueStats = app._jobs
    ? app._jobs.stats()
    : { paused: false, concurrency: 4, running: 0, queued: 0, completed: 0, failed: 0, deadLetter: 0 };
  const plugins = app.listPlugins();
  const dbs = app._dbs ? [...app._dbs.keys()] : [];

  return renderPage({
    title: `${app.name} — DjongJS Studio`,
    initialState: { queueStats, plugins },
    head: `
      <style>
        body { font-family: system-ui, sans-serif; max-width: 1040px; margin: 28px auto; padding: 0 16px; background: #090d16; color: #e2e8f0; }
        h1 { margin: 0 0 6px; color: #38bdf8; }
        .sub { color: #94a3b8; margin-bottom: 24px; font-size: 14px; }
        .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 14px; margin-bottom: 24px; }
        .stat { background: #111827; border: 1px solid #1f2937; border-radius: 10px; padding: 14px; }
        .stat .label { color: #94a3b8; font-size: 12px; text-transform: uppercase; }
        .stat .val { font-size: 24px; font-weight: 700; margin-top: 6px; color: #f8fafc; }
        .panel { background: #111827; border: 1px solid #1f2937; border-radius: 10px; padding: 16px; margin-bottom: 16px; }
        .panel h2 { margin: 0 0 12px; font-size: 16px; color: #f8fafc; }
        code { background: #1e293b; padding: 2px 6px; border-radius: 4px; font-size: 13px; }
        a { color: #38bdf8; text-decoration: none; }
        table { width: 100%; border-collapse: collapse; font-size: 13.5px; }
        th, td { text-align: left; padding: 8px; border-bottom: 1px solid #1f2937; }
      </style>
    `,
    body: `
      <h1>DjongJS Studio</h1>
      <p class="sub">${escapeHtml(app.name)} | <a href="/__djong/docs">API Explorer</a> | <a href="/__djong/health">Health JSON</a></p>

      <div class="grid">
        <div class="stat"><div class="label">Uptime</div><div class="val">${Math.round((Date.now() - app._startedAt) / 1000)}s</div></div>
        <div class="stat"><div class="label">Heap Memory</div><div class="val">${(mem.heapUsed / 1024 / 1024).toFixed(1)} MB</div></div>
        <div class="stat"><div class="label">Routes / RPC</div><div class="val">${routes.length} / ${actions.length}</div></div>
        <div class="stat"><div class="label">Queue (Done / DLQ)</div><div class="val">${queueStats.completed} / ${queueStats.deadLetter}</div></div>
      </div>

      <div class="panel">
        <h2>Plugins (${plugins.length})</h2>
        ${plugins.length === 0 ? '<p>No plugins registered.</p>' : `<table><tr><th>Name</th><th>Status</th><th>Type</th></tr>${plugins.map((p) => `<tr><td><code>${escapeHtml(p.name)}</code></td><td>${p.enabled ? 'enabled' : 'disabled'}</td><td>${p.builtIn ? 'built-in' : 'custom'}</td></tr>`).join('')}</table>`}
      </div>

      <div class="panel">
        <h2>Connected Databases</h2>
        <p>JSON DB: <code>${app._db ? 'active' : 'lazy (idle)'}</code> | SQLite: <code>${app._sql ? 'active' : 'off'}</code> | Named DBs: <code>${dbs.length ? dbs.map(escapeHtml).join(', ') : 'none'}</code></p>
      </div>

      <div class="panel">
        <h2>Routes (${routes.length}) &amp; Cron Jobs (${crons.length})</h2>
        <table>
          <tr><th>Method</th><th>Pattern</th></tr>
          ${routes.map((r) => `<tr><td><code>${escapeHtml(r.method)}</code></td><td><code>${escapeHtml(r.pattern)}</code></td></tr>`).join('')}
        </table>
      </div>
    `,
  });
}
