**Bahasa:** [English](../batteries-backend.md) | **Bahasa Indonesia**

# Referensi Backend Batteries-Included

Semua fitur backend yang biasanya harus dirangkai dari 6+ package npm sudah tersedia langsung di `DjongJS`.

---

## 1. Embedded Reactive JSON DB (`app.db`)

```js
const app = createApp({ dbPath: './data/app.json' });
const posts = app.db.collection('posts');

const created = posts.insert({ title: 'Halo DjongJS', published: true });
const all = posts.find();
posts.update(created.id, { title: 'Judul Baru' });
posts.remove(created.id);

app.db.onChange('posts', (rows) => console.log('Total posts:', rows.length));
```

---

## 2. Native SQLite & Migrations (`app.sql`)

Menggunakan `node:sqlite` bawaan Node 22 (`WAL` mode aktif):

```js
const app = createApp({ sqlitePath: './data/app.sqlite' });

app.sql.migrate([
  { id: '001_users', sql: 'CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT UNIQUE);' },
]);

app.sql.run('INSERT INTO users (email) VALUES (?)', ['budi@jong.dev']);
const user = app.sql.get('SELECT * FROM users WHERE email = ?', ['budi@jong.dev']);
```

---

## 2.5 Universal Database Adapters (`app.connectDb` & `registerDbDriver`)

Hubungkan `DjongJS` ke **database apa pun di dunia** dengan satu antarmuka seragam (`query`, `exec`, `ping`, `close`):

```js
import { createApp, registerDbDriver } from 'djongjs';

const app = createApp();

// Koneksi bawaan zero-dependency:
await app.connectDb('primary', 'sqlite://./data/app.sqlite');
await app.connectDb('events', 'json://./data/events.json');
await app.connectDb('edge_sql', 'http+sql://endpoint-turso-atau-d1', { token: process.env.DB_TOKEN });

// Database eksternal (Postgres, MySQL, MariaDB, MongoDB, Redis, MSSQL, Oracle, dll.):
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
```

---

## 3. Realtime SSE Sync (`app.live` & `app.syncCollection`)

```js
app.syncCollection('todos', 'todos:updated');
app.live.broadcast('notifications', { message: 'Order baru masuk!' });
```

---

## 4. Autentikasi, TTL Cache, i18n, Queue/Cron & AI

- **Auth (`app.auth`)**: `hashPassword()`, `verifyPassword()`, `signToken()`, `verifyToken()`, `sessionCookie()`.
- **TTL Cache (`app.cache`)**: `app.cache.getOrSet('stats', 60_000, async () => ...)`.
- **i18n (`app.i18n`)**: Deteksi otomatis `Accept-Language` / `?lang=` dan terjemahan lewat `ctx.t('key', { name })`.
- **Queue & Cron (`app.queue`, `app.cron`)**:
  - `define(name, fn)`, `enqueue(name, payload, { priority, retries, backoffMs, timeoutMs, delayMs })`, `enqueueBackground(name, payload, opts)`.
  - Kontrol & monitoring: `pause()`, `resume()`, `getJob(id)`, `listJobs(status?)`, `stats()`, `on('completed' | 'failed' | 'dead', fn)`.
  - Dead Letter Queue (DLQ): `listDeadLetter()`, `retryDeadLetter(id)`.
  - Cron: `cron.every('30s', 'job', fn)`.
- **AI-Native (`app.ai`)**: `app.ai.chat(...)` dan `app.ai.streamToLive(...)` via `fetch` native.

---

## 5. Baterai Lanjutan (WebSocket, Telemetry, Circuit Breaker & Studio)

### WebSocket Native RFC 6455 (`DjongWS`)

Upgrade WebSocket RFC 6455 full-duplex, framing, masking, ping/pong, dan broadcast langsung di atas `node:http` + `node:crypto` tanpa dependensi `ws` eksternal:

```js
import { DjongWS } from 'djongjs';

const ws = new DjongWS();
ws.on('connection', (client) => {
  client.send(JSON.stringify({ type: 'welcome' }));
  client.on('message', (data) => ws.broadcast(data));
});
```

### Telemetri & Metrik Prometheus (`createTelemetry`, `metricsPlugin`, `/__djong/metrics`)

Catat jumlah permintaan, rasio error, akumulasi latensi, serta counter kustom, lalu sajikan format teks Prometheus pada `GET /__djong/metrics`:

```js
import { createTelemetry, metricsPlugin } from 'djongjs';

app.plugin(metricsPlugin());
```

### Circuit Breaker (`CircuitBreaker`)

Lindungi panggilan HTTP, AI, dan database keluar dari kegagalan berantai memakai state machine `CLOSED` / `OPEN` / `HALF_OPEN`:

```js
import { CircuitBreaker } from 'djongjs';

const breaker = new CircuitBreaker({ failureThreshold: 5, resetTimeoutMs: 30_000 });
const result = await breaker.exec(() => fetch('https://upstream.example.com/api'));
```

### Visual Studio UI (`/__djong/studio`)

Pantau route HTTP, RPC actions, plugin, kanal SSE `LiveHub` (`/__djong/live`), dan status kesehatan runtime melalui dashboard bawaan di `GET /__djong/studio` (dirender oleh `renderStudio`, otomatis nonaktif saat `DJONG_ENV=production` kecuali diaktifkan secara eksplisit).
