**Languages:** **English** | [Bahasa Indonesia](./README.id.md)

![DjongJS Logo](./assets/djongjs-logo.svg)

# DjongJS (v0.3.0)

**Zero-Dependency, Batteries-Included Full-Stack Reactive JavaScript Framework**

`DjongJS` unifies everything that has historically been fragmented or missing across **Node.js**, **React.js**, and **Next.js** into one cohesive framework with **0 external dependencies** — running natively on **Windows, macOS, and Linux** (requires only **Node.js >= 22**).

> **Philosophy — Inspired by the Nusantara *Djong* Ship:** Named after the legendary ocean-going [*Djong*](https://id.wikipedia.org/wiki/Djong_(kapal)) vessels of Maritime Southeast Asia—renowned for their massive capacity, multi-layered hull strength, and construction without iron nails—`DjongJS` is engineered with **zero external dependencies**, defense-in-depth security, and Web-Standard portability to sail reliably for 20+ years.

---

## Why DjongJS?

| Capability | Node + Express | React + Next.js | **DjongJS** |
| --- | --- | --- | --- |
| **External `node_modules`** | Hundreds of MBs | Hundreds of MBs | **0 dependencies (0 KB)** |
| **Browser Runtime** | N/A | ~45+ KB gzipped (React+Next) | **~2.8 KB gzipped (`/__djong/client.js`)** |
| **Memory & Startup** | Eager | Heavy build/hydration | **Lazy-initialized batteries** |
| Zero-API RPC + Schema Validator | Needs tRPC + Zod | Server Actions (no built-in validator) | **Built-in (`app.action` + `s.*`)** |
| File-Based Routing | Manual | App Router | **Built-in (`app.loadRoutes`)** |
| Reactive UI without `useEffect` / VDOM | None | Virtual DOM + Hydration | **Fine-grained Signals (`signal`, `computed`, `effect`)** |
| Offline-First Mutation Queue | Manual | Manual | **Built-in (`callOffline`, `flushOfflineQueue`)** |
| Realtime Sync (SSE) | Needs Socket.io / Pusher | None | **Built-in (`app.live`, `app.syncCollection`)** |
| Embedded DB & Native SQLite + Migrations | Needs Prisma / drivers | None | **Built-in (`app.db`, `app.sql`)** |
| Auth, Security Headers, CSRF & Rate Limit | Needs Auth.js + Helmet + etc. | Extra libraries needed | **Built-in (`app.auth`, `secureHeaders`, `csrfProtection`, `rateLimit`)** |
| Background Queue, Cron, Cache & i18n | Needs BullMQ + Redis + i18next | None | **Built-in (`app.queue`, `app.cron`, `app.cache`, `app.i18n`)** |
| Portability (20-Year Standard) | Node-only | Next-only | **Web-Standard `app.fetch(Request)`** |

---

## Documentation (English)

1. **[Getting Started & CLI Reference](./docs/getting-started.md)** — Installation, project structure, CLI commands (`create`, `dev`, `start`, `routes`, `codegen`, `test`), and diagnostic endpoints.
2. **[Routing, Middlewares & Zero-API RPC](./docs/routing-and-rpc.md)** — Segment router, Next-style file-based routing, `secureHeaders`, `csrfProtection`, `rateLimit`, `static`, `app.action`, and `s.*` schema validator.
3. **[Reactive UI, SSR & Offline-First Sync](./docs/ui-and-offline.md)** — `signal`, `computed`, `effect`, XSS-safe `html` templates & `raw()`, `ctx.page()` SSR, and `callOffline` / `flushOfflineQueue`.
4. **[Batteries-Included Backend Reference](./docs/batteries-backend.md)** — `DjongDB`, `DjongSQLite` + migrations, `LiveHub` SSE, `JongAuth`, `JongJobs` queue/cron, `JongCache`, `JongI18n`, and `JongAI`.
5. **[Security & 20-Year Longevity Architecture](./docs/security-and-longevity.md)** — Defense-in-depth security, Prototype Pollution guard, CSRF, `maxBodyBytes`, and Web-Standard `app.fetch(Request)`.
6. **[Plugins & Extending DjongJS](./docs/plugins-and-extending.md)** — How to build and share reusable plugins using `app.plugin()`, `unplug()`, and `useDefaults()`.
7. **[Complete API Reference](./docs/api-reference.md)** — Full signatures and options for `createApp`, `JongApp`, `s.*`, `signal`, `html`, `callOffline`, and all batteries.
8. **[Deployment & Production Guide](./docs/deployment.md)** — Production env vars, Docker, Nginx SSE config, Edge/Serverless `app.fetch`, and health/metrics probes.
9. **[Migration Guides](./docs/migration-guides.md)** — Step-by-step migration from Express/Fastify, React + tRPC + Zod, and Next.js.
10. **[Architecture & Internals](./docs/architecture.md)** — Request lifecycle diagram, lazy battery initialization, and zero-hydration SSR.
11. **[API Stability & Release Policy](./docs/api-stability.md)** — Stability levels, semver rules, and the deprecation lifecycle.
12. **[Benchmarking & Stability](./docs/benchmarking.md)** — In-process benchmark output and memory regression gate.
13. **[VS Code Integration](./editors/vscode/README.md)** — Diagnostics, commands, configuration, and snippets.
14. **[Governance](./GOVERNANCE.md)** — Maintainer roles, decisions, release authority, and RFC process.
15. **[Roadmap](./ROADMAP.md)** — Current maturity work and stable 1.0 exit criteria.

---

## Quick Start (60 Seconds)

```bash
# 1. Scaffold a new project
node ./bin/djong.js create my-app

# 2. Run the full built-in test suite (27/27 tests)
node ./bin/djong.js test

# 3. Inspect routes, RPC actions, and crons in the demo app
node ./bin/djong.js routes examples/todo-live/app.js

# 4. Start the demo app with hot file watching
node ./bin/djong.js dev examples/todo-live/app.js
```

---

## Feature Tracker

| Category | Feature | Status | Module |
| --- | --- | --- | --- |
| **Core & Routing** | HTTP Server & Segment Router (`:id`, `*`) | Implemented & Tested | [router.js](./src/core/router.js) |
| **Core & Routing** | File-Based Routing (`index.js`, `[id].js`, `[...slug].js`) | Implemented & Tested | [file-router.js](./src/core/file-router.js) |
| **API & Validation** | Zero-API RPC (`app.action` + client `call()`) | Implemented & Tested | [app.js](./src/core/app.js) |
| **API & Validation** | Built-in Schema Validator (`s.object`, `s.string`, `s.email`, etc.) | Implemented & Tested | [schema.js](./src/core/schema.js) |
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
| **Extensibility** | Plug/Unplug/Toggle Plugins (`app.plugin`, `unplug`) & Default Plugins (`useDefaults`) | Implemented & Tested | [defaults.js](./src/plugins/defaults.js) |
| **Jobs & Cron** | Background Job Queue (with Retry) & Cron (`every()`) | Implemented & Tested | [jobs.js](./src/batteries/jobs.js) |
| **Assets** | Static File Server (`app.static`) + Path-Traversal Guard | Implemented & Tested | [static.js](./src/batteries/static.js) |
| **AI-Native** | Built-in AI Chat, Streaming, `app.ai.structured()`, MCP Server (`/__djong/mcp`), `/__djong/llms.txt` | Implemented & Tested | [mcp.js](./src/core/mcp.js) |
| **Global / i18n** | Built-in Localization (`app.i18n`, `ctx.t`, `Accept-Language`) | Implemented & Tested | [i18n.js](./src/batteries/i18n.js) |
| **Performance** | Built-in TTL Cache (`app.cache.getOrSet`) | Implemented & Tested | [cache.js](./src/batteries/cache.js) |
| **DX & Docs** | Interactive API Explorer (`/__djong/docs`), Studio (`/__djong/studio`), TS Codegen & `createTestClient` | Implemented & Tested | [studio.js](./src/core/studio.js) |
| **Performance** | Built-in TTL Cache (`app.cache.getOrSet`) & Gzip Compression (`compress()`) | Implemented & Tested | [compress.js](./src/batteries/compress.js) |
| **Crypto & 2FA** | AES-256-GCM Encryption & RFC 6238 TOTP 2FA (`DjongCrypto`) | Implemented & Tested | [crypto.js](./src/batteries/crypto.js) |
| **Observability** | Request Tracing (`X-Request-Id`) & Prometheus Metrics (`createTelemetry`) | Implemented & Tested | [telemetry.js](./src/batteries/telemetry.js) |
| **Utilities** | `paginate`, `slugify`, `retry`, `pick`, `omit` | Implemented & Tested | [utils.js](./src/batteries/utils.js) |
| **Events & Webhooks** | Wildcard Pub/Sub (`DjongEvents`) & HMAC-SHA256 Webhooks (`DjongWebhooks`) | Implemented & Tested | [webhooks.js](./src/batteries/webhooks.js) |
| **Data & Export** | Query/Filter/Sort Engine (`queryData`) & CSV/NDJSON Exporter (`toCsv`, `toNdjson`) | Implemented & Tested | [export.js](./src/batteries/export.js) |
| **Resilience** | Circuit Breaker (`CircuitBreaker` CLOSED/OPEN/HALF_OPEN) | Implemented & Tested | [resilience.js](./src/batteries/resilience.js) |
| **Access Control** | Role-Based Access Control (`createRbac`) & Timing-Safe `apiKeyAuth()` | Implemented & Tested | [rbac.js](./src/batteries/rbac.js) |
| **Config & Env** | Built-in `.env` Loader (`loadEnv`) & Validated Config (`defineConfig`) | Implemented & Tested | [env.js](./src/batteries/env.js) |
| **Client State & SPA** | Global Store (`createStore`), SPA Router (`createClientRouter`), Components (`h`, `mount`), `createAction` | Implemented & Tested | [client.js](./src/ui/client.js) |
| **CLI Tooling** | `create`, `dev` (hot watch), `start`, `routes`, `codegen`, `test` | Implemented & Tested | [djong.js](./bin/djong.js) |

---

## Contributing & Community

Contributions are welcome! Please read our guides before opening a PR:
- **[CONTRIBUTING.md](./CONTRIBUTING.md)** — Design principles, directory structure, zero-install local setup, and PR checklist.
- **[CODE_OF_CONDUCT.md](./CODE_OF_CONDUCT.md)** — Community standards.
- **[LICENSE](./LICENSE)** — MIT License.
