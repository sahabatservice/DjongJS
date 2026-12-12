# Changelog

All notable changes to **DjongJS** are documented in this file.

## [0.3.0] - 2026-12-12

### Added
- **Routing & Core**: `app.group()` route grouping, `PATCH` method, `app.onError()`, `ctx.validate()`, `ctx.redirect()`, `ctx.clearCookie()`, and automatic port switching (`autoPort`, IPv4 + IPv6 check).
- **Plugins & Defaults**: Plug/unplug/toggle lifecycle (`app.plugin`, `app.unplug`, `enablePlugin`, `disablePlugin`, `listPlugins`) and built-in default plugins (`useDefaults`, `securityPlugin`, `rateLimitPlugin`, `corsPlugin`, `loggerPlugin`, `metricsPlugin`).
- **Realtime & Uploads**: Native RFC 6455 WebSocket server (`app.ws`) and Multipart File Upload / URL-Encoded Form parser (`ctx.files`, `ctx.form`).
- **Queue & Resilience**: Concurrency limits, priority ordering, timeouts, Dead Letter Queue (`listDeadLetter`, `retryDeadLetter`), `CircuitBreaker`, and `createTelemetry()` (X-Request-Id + Prometheus).
- **Security & Access Control**: `maxBodyBytes`, Prototype Pollution sanitization, `csrfProtection()`, `createRbac()`, `apiKeyAuth()`, and `DjongCrypto` (AES-256-GCM + RFC 6238 TOTP 2FA).
- **Universal Databases**: `app.connectDb()` and `registerDbDriver()` supporting `sqlite://`, `json://`, `memory://`, `http+sql://`, and external drivers (PostgreSQL, MySQL, MongoDB, Redis).
- **DX, Config & Client**: `loadEnv()`, `defineConfig()`, `createTestClient()`, `DjongEvents`, `DjongWebhooks`, `toCsv()`, `toNdjson()`, `queryData()`, `createStore()`, `createClientRouter()`, `/__djong/studio`, `/__djong/docs`, and `djong codegen`.
- **Assets, CI & Docs**: SVG logo & favicon (`assets/djongjs-logo.svg`, `assets/favicon.svg`), GitHub Actions CI/Publish/Pages workflows, and full bilingual documentation (English & Bahasa Indonesia).

## [0.2.0] - 2026-12-12

### Added
- Next-style file-based routing (`app.loadRoutes`), native SQLite + migrations (`DjongSQLite`), XSS-safe `html` templates, offline-first RPC queue (`callOffline`), static file server (`app.static`), and `DjongAI`.

## [0.1.0] - 2026-12-12

### Added
- Initial release: HTTP router, Zero-API RPC (`app.action`), `s.*` schema validator, fine-grained signals, SSE `LiveHub`, `DjongDB`, `DjongAuth`, `DjongJobs`, and `djong` CLI.
