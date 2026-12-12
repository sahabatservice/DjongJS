import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp, s, secureHeaders, rateLimit } from '../../src/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * DjongJS Live Todo example application instance with zero-API RPC,
 * SSE collection sync, background cron, and signal-reactive SSR UI.
 */
export const app = createApp({
  name: 'DjongJS Live Todo',
  dbPath: path.join(__dirname, 'data.json'),
});

// Apply security headers and per-IP rate limiting before registering routes
app.use(secureHeaders());
app.use(rateLimit({ windowMs: 60_000, max: 120 }));

const todos = app.db.collection('todos');

// Seed initial item if empty
if (todos.count() === 0) {
  todos.insert({ title: 'Coba DjongJS: Zero-API RPC + Realtime Signals', done: false });
}

// Auto-broadcast every DB change on `todos` to all connected clients via SSE
app.syncCollection('todos', 'todos:updated');

// Zero-API RPC Actions with built-in schema validation
app.action(
  'todos.create',
  s.object({
    title: s.string().nonempty().max(120),
  }),
  async (input) => {
    // Normalize surrounding whitespace before persisting
    return todos.insert({ title: input.title.trim(), done: false });
  }
);

app.action(
  'todos.toggle',
  s.object({
    id: s.string().nonempty(),
  }),
  async (input) => {
    const existing = todos.findOne({ id: input.id });
    // Surface missing records with HTTP 404 for the RPC error handler
    if (!existing) throw Object.assign(new Error('Todo not found'), { statusCode: 404 });
    return todos.update(input.id, { done: !existing.done });
  }
);

app.action(
  'todos.remove',
  s.object({
    id: s.string().nonempty(),
  }),
  async (input) => {
    const ok = todos.remove(input.id);
    // Surface missing records with HTTP 404 when no matching document was removed
    if (!ok) throw Object.assign(new Error('Todo not found'), { statusCode: 404 });
    return { removed: input.id };
  }
);

// Built-in background cron (no Redis/BullMQ needed)
app.cron.every('30s', 'heartbeat-log', () => {
  const total = todos.count();
  const done = todos.count({ done: true });
  app.live.broadcast('stats:tick', { total, done, ts: new Date().toISOString() });
});

// SSR + Signal-reactive UI (Zero Virtual DOM, Zero useEffect)
app.get('/', (ctx) => {
  const initialTodos = todos.find();
  ctx.page({
    title: 'DjongJS — Realtime Reactive Todo',
    initialState: { todos: initialTodos },
    head: `
      <style>
        body { font-family: system-ui, sans-serif; max-width: 640px; margin: 40px auto; padding: 0 16px; background: #0f172a; color: #e2e8f0; }
        h1 { margin-bottom: 4px; }
        .sub { color: #94a3b8; font-size: 14px; margin-bottom: 24px; }
        form { display: flex; gap: 8px; margin-bottom: 16px; }
        input { flex: 1; padding: 10px 12px; border-radius: 8px; border: 1px solid #334155; background: #1e293b; color: #f8fafc; }
        button { padding: 10px 16px; border-radius: 8px; border: none; background: #38bdf8; color: #0f172a; font-weight: 600; cursor: pointer; }
        ul { list-style: none; padding: 0; display: flex; flex-direction: column; gap: 8px; }
        li { display: flex; align-items: center; justify-content: space-between; padding: 10px 12px; background: #1e293b; border-radius: 8px; }
        li.done span { text-decoration: line-through; color: #64748b; }
        .del { background: #ef4444; color: #fff; padding: 6px 10px; font-size: 12px; }
        .meta { font-size: 13px; color: #38bdf8; margin-bottom: 12px; }
      </style>
    `,
    body: `
      <h1>DjongJS Live Todo</h1>
      <p class="sub">Zero-dependency • Zero-API RPC • Signals • Realtime SSE Sync</p>
      <div id="stats" class="meta"></div>
      <form id="todo-form">
        <input id="todo-input" placeholder="Tambah task baru..." autocomplete="off" />
        <button type="submit">Tambah</button>
      </form>
      <ul id="todo-list"></ul>
    `,
    script: `
      import { signal, computed, effect, call, live, getInitialState, htmlEscape } from '/__djong/client.js';

      const items = signal(getInitialState().todos || []);
      const statsText = computed(() => {
        const list = items.value;
        const done = list.filter((t) => t.done).length;
        return \`Total: \${list.length} | Selesai: \${done}\`;
      });

      const statsEl = document.getElementById('stats');
      const listEl = document.getElementById('todo-list');
      const formEl = document.getElementById('todo-form');
      const inputEl = document.getElementById('todo-input');

      effect(() => {
        statsEl.textContent = statsText.value;
      });

      effect(() => {
        listEl.innerHTML = items.value
          .map(
            (t) => \`
            <li class="\${t.done ? 'done' : ''}">
              <span data-toggle="\${htmlEscape(t.id)}" style="cursor:pointer;flex:1">\${t.done ? '[x] ' : '[ ] '}\${htmlEscape(t.title)}</span>
              <button class="del" data-remove="\${htmlEscape(t.id)}">Hapus</button>
            </li>\`
          )
          .join('');
      });

      // Realtime sync from server DB
      live('todos:updated', (nextTodos) => {
        items.value = nextTodos;
      });

      formEl.addEventListener('submit', async (e) => {
        e.preventDefault();
        const title = inputEl.value.trim();
        if (!title) return;
        inputEl.value = '';
        await call('todos.create', { title });
      });

      listEl.addEventListener('click', async (e) => {
        const toggleId = e.target.getAttribute('data-toggle');
        const removeId = e.target.getAttribute('data-remove');
        if (toggleId) await call('todos.toggle', { id: toggleId });
        if (removeId) await call('todos.remove', { id: removeId });
      });
    `,
  });
});

// Skip binding a port when imported solely for app/route inspection
if (process.env.DJONG_INSPECT_ONLY !== '1') {
  const port = Number(process.env.PORT || 3000);
  const info = await app.listen(port);
  console.log(`[DjongJS] Server running at ${info.url}`);
}
