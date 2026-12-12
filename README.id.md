**Bahasa:** [English](./README.md) | **Bahasa Indonesia**

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./assets/djongjs-logo-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="./assets/djongjs-logo.svg">
  <img alt="DjongJS Logo" src="./assets/djongjs-logo.svg">
</picture>

# DjongJS (v0.3.0)

**Zero-Dependency, Batteries-Included Full-Stack Reactive JavaScript Framework**

`DjongJS` menyatukan semua hal yang selama ini terpisah atau belum ada di **Node.js**, **React.js**, dan **Next.js** ke dalam satu framework kohesif dengan **0 external dependencies** — berjalan native di **Windows, macOS, dan Linux** (cukup **Node.js >= 22**).

> **Filosofi — Terinspirasi dari Kapal *Djong* Nusantara:** Mengambil nama dari kapal samudra legendaris [*Djong*](https://id.wikipedia.org/wiki/Djong_(kapal)) Nusantara—yang terkenal dengan kapasitas besar, lambung berlapis yang tangguh, dan konstruksi tanpa paku besi—`DjongJS` dibangun dengan **0 dependency eksternal**, keamanan berlapis, dan standar Web agar tangguh mengarungi lautan teknologi hingga 20+ tahun ke depan.

---

## Kenapa DjongJS?

| Kemampuan | Node + Express | React + Next.js | **DjongJS** |
| --- | --- | --- | --- |
| **External `node_modules`** | Ratusan MB | Ratusan MB | **0 dependencies (0 KB)** |
| **Browser Runtime** | Tidak ada | ~45+ KB gzipped (React+Next) | **~2.8 KB gzipped (`/__djong/client.js`)** |
| **Memori & Startup** | Eager | Build/hydration berat | **Lazy-initialized batteries** |
| Zero-API RPC + Schema Validator | Perlu tRPC + Zod | Server Actions (tanpa validator bawaan) | **Built-in (`app.action` + `s.*`)** |
| File-Based Routing | Manual | App Router | **Built-in (`app.loadRoutes`)** |
| Reactive UI tanpa `useEffect` / VDOM | Tidak ada | Virtual DOM + Hydration | **Fine-grained Signals (`signal`, `computed`, `effect`)** |
| Offline-First Mutation Queue | Manual | Manual | **Built-in (`callOffline`, `flushOfflineQueue`)** |
| Realtime Sync (SSE) | Perlu Socket.io / Pusher | Tidak ada | **Built-in (`app.live`, `app.syncCollection`)** |
| Embedded DB & Native SQLite + Migrations | Perlu Prisma / driver | Tidak ada | **Built-in (`app.db`, `app.sql`)** |
| Auth, Security Headers, CSRF & Rate Limit | Perlu Auth.js + Helmet + dll. | Perlu library tambahan | **Built-in (`app.auth`, `secureHeaders`, `csrfProtection`, `rateLimit`)** |
| Background Queue, Cron, Cache & i18n | Perlu BullMQ + Redis + i18next | Tidak ada | **Built-in (`app.queue`, `app.cron`, `app.cache`, `app.i18n`)** |
| Portability (20-Year Standard) | Node-only | Next-only | **Web-Standard `app.fetch(Request)`** |

---

## Dokumentasi (Bahasa Indonesia)

1. **[Memulai & Referensi CLI](./docs/id/getting-started.md)** — Instalasi, struktur proyek, perintah CLI (`create`, `dev`, `start`, `routes`, `codegen`, `test`), dan diagnostic endpoints.
2. **[Routing, Middleware & Zero-API RPC](./docs/id/routing-and-rpc.md)** — Segment router, file-based routing, `secureHeaders`, `csrfProtection`, `rateLimit`, `static`, `app.action`, dan `s.*` schema validator.
3. **[Reactive UI, SSR & Offline-First Sync](./docs/id/ui-and-offline.md)** — `signal`, `computed`, `effect`, template `html` anti-XSS & `raw()`, `ctx.page()` SSR, dan `callOffline` / `flushOfflineQueue`.
4. **[Referensi Backend Batteries-Included](./docs/id/batteries-backend.md)** — `DjongDB`, `DjongSQLite` + migrations, `LiveHub` SSE, `JongAuth`, `JongJobs` queue/cron, `JongCache`, `JongI18n`, dan `JongAI`.
5. **[Arsitektur Keamanan & Umur Panjang 20 Tahun](./docs/id/security-and-longevity.md)** — Defense-in-depth security, Prototype Pollution guard, CSRF, `maxBodyBytes`, dan Web-Standard `app.fetch(Request)`.
6. **[Plugin & Ekstensi DjongJS](./docs/id/plugins-and-extending.md)** — Cara membuat, memasang-lepas (`unplug`), dan memakai default plugins (`useDefaults()`).
7. **[Referensi API Lengkap](./docs/id/api-reference.md)** — Signature lengkap `createApp`, `JongApp`, `s.*`, `signal`, `html`, `callOffline`, dan seluruh batteries.
8. **[Panduan Deployment & Produksi](./docs/id/deployment.md)** — Env vars produksi, Docker, Nginx SSE, Edge/Serverless `app.fetch`, dan health/metrics probes.
9. **[Panduan Migrasi](./docs/id/migration-guides.md)** — Panduan pindah dari Express/Fastify, React + tRPC + Zod, dan Next.js.
10. **[Arsitektur & Cara Kerja Internal](./docs/id/architecture.md)** — Diagram siklus request, inisialisasi lazy batteries, dan zero-hydration SSR.

---

## Quick Start (60 Detik)

```bash
# 1. Buat proyek baru
node ./bin/djong.js create my-app

# 2. Jalankan seluruh test suite bawaan (27/27 tests)
node ./bin/djong.js test

# 3. Inspeksi route, RPC action, dan cron pada demo app
node ./bin/djong.js routes examples/todo-live/app.js

# 4. Jalankan demo app dengan hot file watching
node ./bin/djong.js dev examples/todo-live/app.js
```

---

## Feature Tracker

| Kategori | Fitur | Status | Modul |
| --- | --- | --- | --- |
| **Core & Routing** | HTTP Server & Segment Router (`:id`, `*`) | Implemented & Tested | [router.js](./src/core/router.js) |
| **Core & Routing** | File-Based Routing (`index.js`, `[id].js`, `[...slug].js`) | Implemented & Tested | [file-router.js](./src/core/file-router.js) |
| **API & Validation** | Zero-API RPC (`app.action` + client `call()`) | Implemented & Tested | [app.js](./src/core/app.js) |
| **API & Validation** | Built-in Schema Validator (`s.object`, `s.string`, `s.email`, dll.) | Implemented & Tested | [schema.js](./src/core/schema.js) |
| **UI & Reactivity** | Fine-grained Signals (`signal`, `computed`, `effect`, `createRoot` auto-disposal) | Implemented & Tested | [signals.js](./src/ui/signals.js) |
| **UI & Reactivity** | XSS-Safe `html` Tagged Template & `raw()` | Implemented & Tested | [ssr.js](./src/ui/ssr.js) |
| **UI & Reactivity** | Zero-Hydration SSR (`ctx.page`) & Browser Runtime | Implemented & Tested | [client.js](./src/ui/client.js) |
| **Offline-First** | Offline RPC Queue & Auto-Sync (`callOffline`, `flushOfflineQueue`) | Implemented & Tested | [client.js](./src/ui/client.js) |
| **Realtime** | Built-in SSE Live Hub (`app.live`) & Native WebSocket (`app.ws`) | Implemented & Tested | [ws.js](./src/batteries/ws.js) |
| **Uploads & Forms** | Multipart File Upload (`ctx.files`) & URL-Encoded Form Parser (`ctx.form`) | Implemented & Tested | [upload.js](./src/batteries/upload.js) |
| **Database** | Embedded Reactive JSON DB (`app.db.collection`, `onChange`) | Implemented & Tested | [db.js](./src/batteries/db.js) |
| **Database** | Native SQLite Adapter, Migrations & ORM-lite `table()` (`DjongSQLite`) | Implemented & Tested | [sqlite.js](./src/batteries/sqlite.js) |
| **Database** | Universal DB Adapters (`app.connectDb`, `http+sql://`, Postgres/MySQL/Mongo/Redis) | Implemented & Tested | [db-adapters.js](./src/batteries/db-adapters.js) |
| **Auth & Security** | Password Hashing (`scrypt`) & HMAC-SHA256 Session Tokens | Implemented & Tested | [auth.js](./src/batteries/auth.js) |
| **Auth & Security** | Security Headers, CSRF, Rate Limit, Body Limit & Prototype Guard | Implemented & Tested | [security.js](./src/batteries/security.js) |
| **Portability** | Web-Standard `app.fetch(Request)` & Graceful Shutdown | Implemented & Tested | [app.js](./src/core/app.js) |
| **Extensibility** | Pasang-Lepas/Toggle Plugin (`app.plugin`, `unplug`) & Default Plugins (`useDefaults`) | Implemented & Tested | [defaults.js](./src/plugins/defaults.js) |
| **Jobs & Cron** | Background Job Queue (with Retry) & Cron (`every()`) | Implemented & Tested | [jobs.js](./src/batteries/jobs.js) |
| **Assets** | Static File Server (`app.static`) + Path-Traversal Guard | Implemented & Tested | [static.js](./src/batteries/static.js) |
| **AI-Native** | AI Chat, Streaming, `app.ai.structured()`, MCP Server (`/__djong/mcp`), `/__djong/llms.txt` | Implemented & Tested | [mcp.js](./src/core/mcp.js) |
| **Global / i18n** | Built-in Localization (`app.i18n`, `ctx.t`, `Accept-Language`) | Implemented & Tested | [i18n.js](./src/batteries/i18n.js) |
| **Performance** | Built-in TTL Cache (`app.cache.getOrSet`) | Implemented & Tested | [cache.js](./src/batteries/cache.js) |
| **DX & Docs** | Interactive API Explorer (`/__djong/docs`), Studio (`/__djong/studio`), TS Codegen & `createTestClient` | Implemented & Tested | [studio.js](./src/core/studio.js) |
| **Performance** | Built-in TTL Cache (`app.cache.getOrSet`) & Kompresi Gzip (`compress()`) | Implemented & Tested | [compress.js](./src/batteries/compress.js) |
| **Crypto & 2FA** | Enkripsi AES-256-GCM & TOTP 2FA RFC 6238 (`DjongCrypto`) | Implemented & Tested | [crypto.js](./src/batteries/crypto.js) |
| **Observability** | Request Tracing (`X-Request-Id`) & Prometheus Metrics (`createTelemetry`) | Implemented & Tested | [telemetry.js](./src/batteries/telemetry.js) |
| **Utilities** | `paginate`, `slugify`, `retry`, `pick`, `omit` | Implemented & Tested | [utils.js](./src/batteries/utils.js) |
| **Events & Webhooks** | Wildcard Pub/Sub (`DjongEvents`) & Webhook HMAC-SHA256 (`DjongWebhooks`) | Implemented & Tested | [webhooks.js](./src/batteries/webhooks.js) |
| **Data & Export** | Engine Query/Filter/Sort (`queryData`) & Exporter CSV/NDJSON (`toCsv`, `toNdjson`) | Implemented & Tested | [export.js](./src/batteries/export.js) |
| **Resilience** | Circuit Breaker (`CircuitBreaker` CLOSED/OPEN/HALF_OPEN) | Implemented & Tested | [resilience.js](./src/batteries/resilience.js) |
| **Access Control** | Role-Based Access Control (`createRbac`) & `apiKeyAuth()` Timing-Safe | Implemented & Tested | [rbac.js](./src/batteries/rbac.js) |
| **Config & Env** | Loader `.env` Bawaan (`loadEnv`) & Validasi Config (`defineConfig`) | Implemented & Tested | [env.js](./src/batteries/env.js) |
| **Client State & SPA** | Global Store (`createStore`), SPA Router (`createClientRouter`), Komponen (`h`, `mount`), `createAction` | Implemented & Tested | [client.js](./src/ui/client.js) |
| **CLI Tooling** | `create`, `dev` (hot watch), `start`, `routes`, `codegen`, `test` | Implemented & Tested | [djong.js](./bin/djong.js) |

---

## Kontribusi & Komunitas

Kontribusi sangat terbuka! Lihat panduan lengkapnya sebelum mengirim PR:
- **[CONTRIBUTING.md](./CONTRIBUTING.md)** — Prinsip desain, struktur folder, setup lokal (0 `npm install`), dan checklist PR.
- **[CODE_OF_CONDUCT.md](./CODE_OF_CONDUCT.md)** — Kode etik komunitas.
- **[LICENSE](./LICENSE)** — Lisensi MIT (bebas dipakai untuk proyek pribadi maupun komersial).
