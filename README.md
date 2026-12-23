<p align="right"><strong>English</strong> | <a href="./README.id.md">Bahasa Indonesia</a></p>

<div align="center">

<img src="./assets/djongjs-logo.svg" alt="DjongJS Logo" width="280" />

# DjongJS

**Zero-dependency, batteries-included full-stack reactive JavaScript framework for Node.js.**

[![npm](https://img.shields.io/npm/v/djongjs?style=flat-square&color=CB3837)](https://www.npmjs.com/package/djongjs)
[![DjongJS CI](https://github.com/sahabatservice/DjongJS/actions/workflows/ci.yml/badge.svg)](https://github.com/sahabatservice/DjongJS/actions/workflows/ci.yml)
[![DjongJS Docs](https://github.com/sahabatservice/DjongJS/actions/workflows/pages.yml/badge.svg)](https://sahabatservice.github.io/DjongJS/)
[![Dependencies: 0](https://img.shields.io/badge/Dependencies-0-16a34a)](./package.json)
[![Node.js >= 22](https://img.shields.io/badge/Node.js-%3E%3D22-339933)](https://nodejs.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-0284c7)](./LICENSE)

[npm](https://www.npmjs.com/package/djongjs) &middot;
[Docs](https://sahabatservice.github.io/DjongJS/) &middot;
[Playground](https://sahabatservice.github.io/DjongJS/playground.html) &middot;
[Examples](./examples/) &middot;
[Djong Ecosystem Portal](https://sahabatservice.github.io/)

</div>

---

## Overview & Philosophy

`DjongJS` consolidates HTTP routing, Zero-API RPC, schema validation, fine-grained reactive UI signals, zero-hydration SSR, native SQLite, realtime transport, authentication, observability, and AI/MCP tooling into a single cohesive framework built solely on Node.js standard modules (`>= 22.0.0`) with **0 external dependencies**.

Named after the Nusantara ocean-going [*Djong*](https://id.wikipedia.org/wiki/Djong_(kapal)) vessels—constructed with multi-layered wooden hulls and wooden dowels without iron nails—`DjongJS` avoids external dependency trees, enforces defense-in-depth security by default, and exposes a Web-Standard `app.fetch(Request)` interface designed for long-term portability across Node.js, edge, and serverless runtimes.

---

## Quick Start

```js
import { createApp, s, secureHeaders, rateLimit } from './src/index.js';

const app = createApp({ name: 'DjongJS API' });
app.use(secureHeaders({ csp: true, hsts: true }));
app.use(rateLimit({ windowMs: 60_000, max: 120 }));
app.enableMcp();

app.get('/', (ctx) => ctx.json({ ok: true, message: 'Hello from DjongJS' }));

app.action(
  'users.greet',
  s.object({ name: s.string().min(2) }),
  async (input) => ({ greeting: `Hello, ${input.name}!` })
);

app.listen(3000);
```

Run the built-in test suite or start the live example:

```bash
node ./bin/djong.js test
node ./bin/djong.js dev examples/todo-live/app.js
```

---

## Built-in Capabilities

| Domain | Capabilities | Primary APIs / Endpoints |
| --- | --- | --- |
| **Core & Routing** | Segment router (`:id`, `*`), file-based routing, Zero-API RPC, fluent schema validator, plug/unplug plugin lifecycle, Web-Standard `app.fetch(Request)` | `createApp`, `app.loadRoutes`, `app.action`, `s.*`, `app.plugin`, `app.useDefaults` |
| **UI, SSR & Offline** | Fine-grained signals (`signal`, `computed`, `effect`, `createRoot`), XSS-safe `html` templates, zero-hydration SSR, ~2.8 KB browser runtime, offline RPC queue | `ctx.page`, `html`, `raw`, `/__djong/client.js`, `callOffline`, `flushOfflineQueue` |
| **Security** | SSRF URL guard, per-request CSP Nonce, HSTS, HMAC-SHA256 tokens with `jti` revocation, brute-force login lockout, secret redaction, CSRF, rate limit, RBAC, AES-256-GCM, RFC 6238 TOTP | `isSafeExternalUrl`, `secureHeaders`, `redactSecrets`, `DjongAuth`, `createLoginGuard`, `csrfProtection`, `rateLimit`, `createRbac`, `DjongCrypto` |
| **Realtime** | Server-Sent Events (SSE) channel hub with DB collection auto-sync, native RFC 6455 WebSocket server | `app.live`, `app.syncCollection`, `/__djong/live`, `app.ws`, `DjongWS` |
| **AI & MCP** | Multi-provider AI client (chat, streaming, structured output), built-in JSON-RPC 2.0 MCP server, LLM manifest | `app.ai`, `app.ai.structured`, `app.enableMcp()`, `/__djong/mcp`, `/__djong/llms.txt` |
| **Data & Backend** | Reactive JSON DB, native `node:sqlite` + migrations + `table()`, universal DB adapters, TTL cache, gzip compression, background jobs & cron, i18n, events, HMAC webhooks, CSV/NDJSON export | `app.db`, `app.sql`, `connectDatabase`, `app.cache`, `app.queue`, `app.cron`, `app.i18n`, `DjongEvents`, `DjongWebhooks` |
| **Telemetry & Prometheus** | Request tracing (`X-Request-Id`), in-flight/latency tracking, Prometheus text exposition endpoint | `createTelemetry`, `metricsPlugin`, `/__djong/metrics` |
| **Resilience** | `CLOSED` / `OPEN` / `HALF_OPEN` circuit breaker state machine, graceful shutdown | `CircuitBreaker` |
| **Studio UI & DX** | Built-in Studio dashboard, interactive API explorer, health probe, TypeScript codegen, test client, CLI scaffolding | `/__djong/studio`, `/__djong/docs`, `/__djong/health`, `createTestClient`, `bin/djong.js` |

---

## Installation (Windows / macOS / Linux)

Requires **Node.js >= 22.0.0** with **0 external runtime dependencies**.

### Package Manager (npm)

Install from [npm](https://www.npmjs.com/package/djongjs) or scaffold a new project:

```bash
npm install djongjs
```

```bash
npx create-djong my-app --lang js
```

### From Source

#### Windows (PowerShell)

```powershell
winget install OpenJS.NodeJS.LTS
git clone https://github.com/sahabatservice/DjongJS.git
cd DjongJS
node ./bin/djong.js doctor
node ./bin/djong.js test
```

#### macOS (Homebrew)

```bash
brew install node@22
git clone https://github.com/sahabatservice/DjongJS.git
cd DjongJS
node ./bin/djong.js doctor
node ./bin/djong.js test
```

#### Linux (Ubuntu / Debian)

```bash
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt-get install -y nodejs git
git clone https://github.com/sahabatservice/DjongJS.git
cd DjongJS
node ./bin/djong.js doctor
node ./bin/djong.js test
```

---

## Documentation & Examples

- **Live Documentation Site:** [sahabatservice.github.io/DjongJS](https://sahabatservice.github.io/DjongJS/)
- **Interactive Playground:** [sahabatservice.github.io/DjongJS/playground.html](https://sahabatservice.github.io/DjongJS/playground.html)
- **Live Example App:** [examples/todo-live/app.js](./examples/todo-live/app.js) (`node ./bin/djong.js dev examples/todo-live/app.js`)

| Guide | Description |
| --- | --- |
| [Getting Started](./docs/getting-started.md) | Requirements, project scaffolding, CLI commands, and diagnostic endpoints |
| [Routing & Zero-API RPC](./docs/routing-and-rpc.md) | Segment router, file-based routing, middlewares, `app.action`, and `s.*` |
| [Reactive UI, SSR & Offline](./docs/ui-and-offline.md) | Signals, XSS-safe `html` templates, `ctx.page()`, and offline queue |
| [Batteries Backend](./docs/batteries-backend.md) | `DjongDB`, `DjongSQLite`, `LiveHub`, `DjongAuth`, jobs, cache, i18n, and AI |
| [Security & Longevity](./docs/security-and-longevity.md) | Defense-in-depth guards, SSRF/CSP/HSTS, revocation, and Web-Standard `fetch` |
| [Plugins & Extending](./docs/plugins-and-extending.md) | Plugin contract, `app.plugin()`, `unplug()`, and `useDefaults()` |
| [API Reference](./docs/api-reference.md) | Complete signatures for core, UI, and backend modules |
| [Deployment](./docs/deployment.md) | Production env vars, Docker, Nginx SSE, Edge/Serverless, and probes |
| [Migration Guides](./docs/migration-guides.md) | Migrating from Express/Fastify, React + tRPC + Zod, and Next.js |
| [Architecture](./docs/architecture.md) | Request lifecycle, lazy battery initialization, and zero-hydration SSR |

Additional repository references: [API Stability](./docs/api-stability.md), [Benchmarking](./docs/benchmarking.md), [VS Code Extension](./editors/vscode/README.md), [Governance](./GOVERNANCE.md), [Roadmap](./ROADMAP.md), and [Contributing](./CONTRIBUTING.md).

---

## Djong Ecosystem

All projects in the Djong Ecosystem share zero external dependencies and a consistent architectural model. Browse the full matrix and cross-framework benchmarks at the [Djong Ecosystem Portal](https://sahabatservice.github.io/).

| Project | Runtime / Target | External Deps | Links |
| --- | --- | --- | --- |
| **DjongJS** *(this repo)* | Node.js >= 22 | `0` | [Docs](https://sahabatservice.github.io/DjongJS/) · [Playground](https://sahabatservice.github.io/DjongJS/playground.html) · [Source](https://github.com/sahabatservice/DjongJS) |
| **DjongPY** | Python >= 3.11 (ASGI 3.0) | `0` | [Docs](https://sahabatservice.github.io/DjongPY/) · [Playground](https://sahabatservice.github.io/DjongPY/playground.html) · [Source](https://github.com/sahabatservice/DjongPY) |
| **DjongPHP** | PHP >= 8.1 (PSR-4) | `0` | [Docs](https://sahabatservice.github.io/DjongPHP/) · [Playground](https://sahabatservice.github.io/DjongPHP/playground.html) · [Source](https://github.com/sahabatservice/DjongPHP) |
| **DjongNET** | .NET 9 (Pure BCL) | `0` | [Docs](https://sahabatservice.github.io/DjongNET/) · [Playground](https://sahabatservice.github.io/DjongNET/playground.html) · [Source](https://github.com/sahabatservice/DjongNET) |
| **DjongGO** | Go >= 1.23 (`http.Handler`) | `0` | [Docs](https://sahabatservice.github.io/DjongGO/) · [Playground](https://sahabatservice.github.io/DjongGO/playground.html) · [Source](https://github.com/sahabatservice/DjongGO) |
| **DjongRS** | Rust 2021 (Pure `std`) | `0` | [Docs](https://sahabatservice.github.io/DjongRS/) · [Playground](https://sahabatservice.github.io/DjongRS/playground.html) · [Source](https://github.com/sahabatservice/DjongRS) |
| **DjongLang** | `.djong` Language (JS/Py/C11) | `0` | [Docs](https://sahabatservice.github.io/DjongLang/) · [Playground](https://sahabatservice.github.io/DjongLang/playground.html) · [Source](https://github.com/sahabatservice/DjongLang) |

---

## License

Released under the [MIT License](./LICENSE).
