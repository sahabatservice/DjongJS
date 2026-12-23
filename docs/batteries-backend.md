**Languages:** **English** | [Bahasa Indonesia](./id/batteries-backend.md)

# Batteries-Included Backend Reference

Everything you normally stitch together from 6+ npm packages is built directly into `DjongJS`.

---

## 1. Embedded Reactive JSON Database (`app.db`)

`app.db` (`DjongDB`) provides atomic JSON persistence (or `:memory:`) with reactive change listeners:

```js
const app = createApp({ dbPath: './data/app.json' });
const posts = app.db.collection('posts');

// CRUD
const created = posts.insert({ title: 'Hello DjongJS', published: true });
const all = posts.find();
const one = posts.findOne({ id: created.id });
posts.update(created.id, { title: 'Updated Title' });
posts.remove(created.id);
const total = posts.count({ published: true });

// Reactive listener
const unsubscribe = app.db.onChange('posts', (rows) => {
  console.log('Posts updated, total:', rows.length);
});
```

---

## 2. Native SQLite & Idempotent Migrations (`app.sql`)

Powered by Node 22's native `node:sqlite` (`WAL` mode enabled by default):

```js
const app = createApp({ sqlitePath: './data/app.sqlite' });

// Run idempotent migrations (tracked in _jong_migrations table)
app.sql.migrate([
  {
    id: '001_create_users',
    sql: `CREATE TABLE users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL
    );`,
  },
]);

app.sql.run('INSERT INTO users (email, name) VALUES (?, ?)', ['budi@jong.dev', 'Budi']);
const user = app.sql.get('SELECT * FROM users WHERE email = ?', ['budi@jong.dev']);
const users = app.sql.query('SELECT id, email, name FROM users');
```

---

## 2.5 Universal Database Adapters (`app.connectDb` & `registerDbDriver`)

Connect to **any database in the world** using a unified interface (`query`, `exec`, `ping`, `close`):

```js
import { createApp, registerDbDriver } from 'djongjs';

const app = createApp();

// Built-in zero-dependency connections:
await app.connectDb('primary', 'sqlite://./data/app.sqlite');
await app.connectDb('events', 'json://./data/events.json');
await app.connectDb('edge_sql', 'http+sql://your-turso-or-d1-endpoint', { token: process.env.DB_TOKEN });

// External databases (Postgres, MySQL, MariaDB, MongoDB, Redis, MSSQL, Oracle, etc.):
registerDbDriver('postgres', async (uri) => {
  const { Pool } = await import('pg');
  const pool = new Pool({ connectionString: uri });
  return {
    query: async (sql, params) => (await pool.query(sql, params)).rows,
    exec: async (sql, params) => pool.query(sql, params),
    ping: async () => Boolean(await pool.query('SELECT 1')),
    close: async () => pool.end(),
  };
});

await app.connectDb('pg', process.env.DATABASE_URL);

app.get('/users', async (ctx) => {
  const users = await ctx.dbs.get('pg').query('SELECT id, email FROM users');
  ctx.json({ users });
});
```

---

## 3. Realtime SSE Sync (`app.live` & `app.syncCollection`)

Broadcast live updates to all connected browsers over `/__djong/live` without Socket.io or Pusher:

```js
// Option A: Auto-sync any DjongDB collection mutation
app.syncCollection('todos', 'todos:updated');

// Option B: Manual broadcast on custom channels
app.live.broadcast('notifications', { message: 'New order received!' });
```

On the client:

```js
import { live } from '/__djong/client.js';

live('todos:updated', (todos) => {
  console.log('Realtime update:', todos);
});
```

---

## 4. Authentication & Signed Sessions (`app.auth`)

Uses Node's native `crypto.scryptSync`, `timingSafeEqual`, and HMAC-SHA256:

```js
app.action('auth.register', s.object({ email: s.string().email(), password: s.string().min(8) }), async (input, ctx) => {
  const passwordHash = ctx.auth.hashPassword(input.password);
  const user = ctx.db.collection('users').insert({ email: input.email, passwordHash });
  const cookie = ctx.auth.sessionCookie('jong_session', { userId: user.id, email: user.email });
  ctx.setCookie(cookie);
  return { userId: user.id };
});

app.get('/me', (ctx) => {
  if (!ctx.user) return ctx.json({ ok: false, error: 'Unauthorized' }, 401);
  ctx.json({ user: ctx.user });
});
```

---

## 5. Background Queue & Cron Scheduler (`app.queue`, `app.cron`)

Run async jobs with concurrency limits, priority ordering, exponential backoff retries, per-job timeouts, Dead Letter Queue (DLQ), and pause/resume without Redis or BullMQ:

```js
app.queue.define('send-email', async (payload) => {
  return { sentTo: payload.to };
});

// Enqueue with priority, retries, and timeout
await app.queue.enqueue(
  'send-email',
  { to: 'user@djong.dev' },
  { priority: 10, retries: 3, backoffMs: 200, timeoutMs: 5000 }
);

// Fire-and-forget background job
const { id } = app.queue.enqueueBackground('send-email', { to: 'vip@djong.dev' });

// Inspect status, pause/resume, and recover Dead Letter Queue
app.queue.stats();           // { paused, concurrency, running, queued, completed, failed, deadLetter }
app.queue.listDeadLetter();  // Jobs that exhausted all retries
await app.queue.retryDeadLetter(id);

// Recurring cron job ('500ms', '10s', '5m', '1h')
app.cron.every('30s', 'cleanup-temp', async () => {
  console.log('Running scheduled cleanup...');
});
```

---

## 6. AI-Native Chat & Live Streaming (`app.ai`)

Works with OpenAI-compatible and local Ollama endpoints via native `fetch`:

```js
const app = createApp({
  ai: {
    endpoint: process.env.JONG_AI_ENDPOINT || 'https://api.openai.com/v1/chat/completions',
    apiKey: process.env.OPENAI_API_KEY,
    model: 'gpt-4o-mini',
  },
});

// Standard completion
const answer = await app.ai.chat('Explain signals in 1 sentence.');

// Stream tokens directly into a realtime LiveHub channel
app.action('ai.ask', s.object({ prompt: s.string().nonempty() }), async (input, ctx) => {
  await app.ai.streamToLive(ctx.live, 'ai:stream', input.prompt);
  return { streamed: true };
});
```

---

## 7. Native RFC 6455 WebSocket (`DjongWS`)

Full-duplex RFC 6455 WebSocket upgrade, framing, masking, ping/pong, and broadcast rooms implemented directly on Node's `node:http` + `node:crypto` (zero external `ws` dependency):

```js
import { DjongWS } from 'djongjs';

const ws = new DjongWS();
ws.on('connection', (client) => {
  client.send(JSON.stringify({ type: 'welcome' }));
  client.on('message', (data) => ws.broadcast(data));
});
```

---

## 8. Telemetry & Prometheus Metrics (`createTelemetry`, `metricsPlugin`, `/__djong/metrics`)

Track request counts, error rates, latency sums, and custom counters, then expose Prometheus text exposition format at `GET /__djong/metrics`:

```js
import { createTelemetry, metricsPlugin } from 'djongjs';

app.plugin(metricsPlugin());
// Or use standalone telemetry:
const telemetry = createTelemetry();
```

---

## 9. Circuit Breaker (`CircuitBreaker`)

Protect outbound HTTP, AI, and database calls against cascading failures using the `CLOSED` / `OPEN` / `HALF_OPEN` state machine:

```js
import { CircuitBreaker } from 'djongjs';

const breaker = new CircuitBreaker({ failureThreshold: 5, resetTimeoutMs: 30_000 });
const result = await breaker.exec(() => fetch('https://upstream.example.com/api'));
```

---

## 10. Visual Studio UI (`/__djong/studio`)

Inspect registered HTTP routes, RPC actions, plugins, live SSE channels, and runtime health from the built-in browser dashboard at `GET /__djong/studio` (rendered by `renderStudio`, automatically disabled in `DJONG_ENV=production` unless explicitly enabled).
