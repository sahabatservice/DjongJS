<p align="right"><a href="./README.md">English</a> | <strong>Bahasa Indonesia</strong></p>

<div align="center">

<img src="./assets/djongjs-logo.svg" alt="Logo DjongJS" width="280" />

# DjongJS

**Framework JavaScript full-stack reaktif, zero-dependency, dan batteries-included untuk Node.js.**

[![npm](https://img.shields.io/npm/v/djongjs?style=flat-square&color=CB3837)](https://www.npmjs.com/package/djongjs)
[![DjongJS CI](https://github.com/sahabatservice/DjongJS/actions/workflows/ci.yml/badge.svg)](https://github.com/sahabatservice/DjongJS/actions/workflows/ci.yml)
[![Dokumentasi DjongJS](https://github.com/sahabatservice/DjongJS/actions/workflows/pages.yml/badge.svg)](https://sahabatservice.github.io/DjongJS/id/)
[![Dependencies: 0](https://img.shields.io/badge/Dependencies-0-16a34a)](./package.json)
[![Node.js >= 22](https://img.shields.io/badge/Node.js-%3E%3D22-339933)](https://nodejs.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-0284c7)](./LICENSE)

[npm](https://www.npmjs.com/package/djongjs) &middot;
[Docs](https://sahabatservice.github.io/DjongJS/id/) &middot;
[Playground](https://sahabatservice.github.io/DjongJS/playground.html) &middot;
[Examples](./examples/) &middot;
[Djong Ecosystem Portal](https://sahabatservice.github.io/)

</div>

---

## Ringkasan & Filosofi

`DjongJS` menyatukan HTTP routing, Zero-API RPC, validasi skema, sinyal UI reaktif, SSR tanpa hidrasi, SQLite native, transport realtime, autentikasi, observabilitas, dan perangkat AI/MCP ke dalam satu framework kohesif berbasis modul standar Node.js (`>= 22.0.0`) dengan **0 dependency eksternal**.

Mengambil inspirasi dari kapal samudra [*Djong*](https://id.wikipedia.org/wiki/Djong_(kapal)) Nusantara—yang dibangun dengan lambung berlapis dan pasak kayu tanpa paku besi—`DjongJS` menghindari rantai dependency eksternal, menerapkan keamanan berlapis secara bawaan, serta menyediakan antarmuka standar Web `app.fetch(Request)` untuk portabilitas jangka panjang di Node.js, edge, maupun serverless.

---

## Mulai Cepat

```js
import { createApp, s, secureHeaders, rateLimit } from './src/index.js';

const app = createApp({ name: 'DjongJS API' });
app.use(secureHeaders({ csp: true, hsts: true }));
app.use(rateLimit({ windowMs: 60_000, max: 120 }));
app.enableMcp();

app.get('/', (ctx) => ctx.json({ ok: true, message: 'Halo dari DjongJS' }));

app.action(
  'users.greet',
  s.object({ name: s.string().min(2) }),
  async (input) => ({ greeting: `Halo, ${input.name}!` })
);

app.listen(3000);
```

Jalankan test suite bawaan atau contoh aplikasi realtime:

```bash
node ./bin/djong.js test
node ./bin/djong.js dev examples/todo-live/app.js
```

---

## Kapabilitas Bawaan

| Domain | Kapabilitas | API / Endpoint Utama |
| --- | --- | --- |
| **Core & Routing** | Segment router (`:id`, `*`), file-based routing, Zero-API RPC, validator skema, siklus hidup plugin plug/unplug, standar Web `app.fetch(Request)` | `createApp`, `app.loadRoutes`, `app.action`, `s.*`, `app.plugin`, `app.useDefaults` |
| **UI, SSR & Offline** | Fine-grained signals (`signal`, `computed`, `effect`, `createRoot`), template `html` anti-XSS, SSR tanpa hidrasi, runtime browser ~2.8 KB, antrean RPC offline | `ctx.page`, `html`, `raw`, `/__djong/client.js`, `callOffline`, `flushOfflineQueue` |
| **Keamanan** | Guard SSRF URL, CSP Nonce per-request, HSTS, token HMAC-SHA256 dengan pencabutan `jti`, lockout brute-force login, redaksi secret, CSRF, rate limit, RBAC, AES-256-GCM, TOTP RFC 6238 | `isSafeExternalUrl`, `secureHeaders`, `redactSecrets`, `DjongAuth`, `createLoginGuard`, `csrfProtection`, `rateLimit`, `createRbac`, `DjongCrypto` |
| **Realtime** | Hub Server-Sent Events (SSE) dengan sinkronisasi koleksi DB otomatis, server WebSocket RFC 6455 native | `app.live`, `app.syncCollection`, `/__djong/live`, `app.ws`, `DjongWS` |
| **AI & MCP** | Klien AI multi-provider (chat, streaming, output terstruktur), server MCP JSON-RPC 2.0 bawaan, manifes LLM | `app.ai`, `app.ai.structured`, `app.enableMcp()`, `/__djong/mcp`, `/__djong/llms.txt` |
| **Data & Backend** | DB JSON reaktif, `node:sqlite` native + migrasi + `table()`, adapter DB universal, cache TTL, kompresi gzip, job antrean & cron, i18n, event, webhook HMAC, ekspor CSV/NDJSON | `app.db`, `app.sql`, `connectDatabase`, `app.cache`, `app.queue`, `app.cron`, `app.i18n`, `DjongEvents`, `DjongWebhooks` |
| **Telemetri & Prometheus** | Tracing request (`X-Request-Id`), pelacakan in-flight/latensi, endpoint teks Prometheus | `createTelemetry`, `metricsPlugin`, `/__djong/metrics` |
| **Resiliensi** | Mesin status circuit breaker `CLOSED` / `OPEN` / `HALF_OPEN`, graceful shutdown | `CircuitBreaker` |
| **Studio UI & DX** | Dashboard Studio bawaan, API explorer interaktif, probe kesehatan, codegen TypeScript, test client, CLI scaffolding | `/__djong/studio`, `/__djong/docs`, `/__djong/health`, `createTestClient`, `bin/djong.js` |

---

## Instalasi (Windows / macOS / Linux)

Membutuhkan **Node.js >= 22.0.0** dengan **0 dependency runtime eksternal**.

### Package Manager (npm)

Pasang langsung dari [npm](https://www.npmjs.com/package/djongjs) atau buat proyek baru dengan `create-djong`:

```bash
npm install djongjs
```

```bash
npx create-djong my-app --lang js
```

### Dari Source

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

## Dokumentasi & Contoh

- **Situs Dokumentasi:** [sahabatservice.github.io/DjongJS/id/](https://sahabatservice.github.io/DjongJS/id/)
- **Playground Interaktif:** [sahabatservice.github.io/DjongJS/playground.html](https://sahabatservice.github.io/DjongJS/playground.html)
- **Contoh Aplikasi Realtime:** [examples/todo-live/app.js](./examples/todo-live/app.js) (`node ./bin/djong.js dev examples/todo-live/app.js`)

| Panduan | Deskripsi |
| --- | --- |
| [Memulai & Referensi CLI](./docs/id/getting-started.md) | Persyaratan, scaffolding proyek, perintah CLI, dan endpoint diagnostik |
| [Routing & Zero-API RPC](./docs/id/routing-and-rpc.md) | Segment router, file-based routing, middleware, `app.action`, dan `s.*` |
| [UI Reaktif, SSR & Offline](./docs/id/ui-and-offline.md) | Signals, template `html` anti-XSS, `ctx.page()`, dan antrean offline |
| [Backend Batteries](./docs/id/batteries-backend.md) | `DjongDB`, `DjongSQLite`, `LiveHub`, `DjongAuth`, jobs, cache, i18n, dan AI |
| [Keamanan & 20 Tahun](./docs/id/security-and-longevity.md) | Keamanan berlapis, SSRF/CSP/HSTS, pencabutan token, dan standar Web `fetch` |
| [Plugin & Ekstensi](./docs/id/plugins-and-extending.md) | Kontrak plugin, `app.plugin()`, `unplug()`, dan `useDefaults()` |
| [Referensi API](./docs/id/api-reference.md) | Signature lengkap modul core, UI, dan backend |
| [Deployment](./docs/id/deployment.md) | Env produksi, Docker, Nginx SSE, Edge/Serverless, dan probe kesehatan |
| [Panduan Migrasi](./docs/id/migration-guides.md) | Migrasi dari Express/Fastify, React + tRPC + Zod, dan Next.js |
| [Arsitektur](./docs/id/architecture.md) | Siklus request, lazy initialization, dan SSR tanpa hidrasi |

Referensi tambahan: [CONTRIBUTING.md](./CONTRIBUTING.md), [CODE_OF_CONDUCT.md](./CODE_OF_CONDUCT.md), [GOVERNANCE.md](./GOVERNANCE.md), dan [ROADMAP.md](./ROADMAP.md).

---

## Ekosistem Djong

Seluruh proyek di Ekosistem Djong dibangun tanpa dependency eksternal dengan model arsitektur yang konsisten. Lihat matriks lengkap dan benchmark lintas bahasa di [Djong Ecosystem Portal](https://sahabatservice.github.io/).

| Proyek | Runtime / Target | External Deps | Tautan |
| --- | --- | --- | --- |
| **DjongJS** *(repo ini)* | Node.js >= 22 | `0` | [Docs](https://sahabatservice.github.io/DjongJS/id/) · [Playground](https://sahabatservice.github.io/DjongJS/playground.html) · [Source](https://github.com/sahabatservice/DjongJS) |
| **DjongPY** | Python >= 3.11 (ASGI 3.0) | `0` | [Docs](https://sahabatservice.github.io/DjongPY/id/) · [Playground](https://sahabatservice.github.io/DjongPY/playground.html) · [Source](https://github.com/sahabatservice/DjongPY) |
| **DjongPHP** | PHP >= 8.1 (PSR-4) | `0` | [Docs](https://sahabatservice.github.io/DjongPHP/id/) · [Playground](https://sahabatservice.github.io/DjongPHP/playground.html) · [Source](https://github.com/sahabatservice/DjongPHP) |
| **DjongNET** | .NET 9 (Pure BCL) | `0` | [Docs](https://sahabatservice.github.io/DjongNET/id/) · [Playground](https://sahabatservice.github.io/DjongNET/playground.html) · [Source](https://github.com/sahabatservice/DjongNET) |
| **DjongGO** | Go >= 1.23 (`http.Handler`) | `0` | [Docs](https://sahabatservice.github.io/DjongGO/id/) · [Playground](https://sahabatservice.github.io/DjongGO/playground.html) · [Source](https://github.com/sahabatservice/DjongGO) |
| **DjongRS** | Rust 2021 (Pure `std`) | `0` | [Docs](https://sahabatservice.github.io/DjongRS/id/) · [Playground](https://sahabatservice.github.io/DjongRS/playground.html) · [Source](https://github.com/sahabatservice/DjongRS) |
| **DjongLang** | Bahasa `.djong` (JS/Py/C11) | `0` | [Docs](https://sahabatservice.github.io/DjongLang/id/) · [Playground](https://sahabatservice.github.io/DjongLang/playground.html) · [Source](https://github.com/sahabatservice/DjongLang) |

---

## Lisensi

Dirilis di bawah [Lisensi MIT](./LICENSE).
