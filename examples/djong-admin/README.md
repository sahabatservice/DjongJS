# DjongAdmin

**DjongAdmin** is a complete, zero-dependency, full-stack enterprise showcase application built exclusively on **DjongJS** (`../../src/index.js`).

## Features Demonstrated

- **Enterprise Security**
  - Strict security headers via `secureHeaders({ csp: true, hsts: true })` with per-request CSP nonces (`ctx.cspNonce`).
  - CSRF Origin/Referer enforcement via `csrfProtection()`.
  - Fixed-window IP rate limiting via `rateLimit()`.
  - `DjongAuth`: scrypt password hashing, brute-force login lockout, HMAC-SHA256 `HttpOnly` signed session cookies, and `jti` token revocation via `revokeToken()` on logout.
  - `DjongCrypto`: AES-256-GCM encrypted TOTP secrets at rest and RFC 6238 TOTP 2FA code generation/verification demo.
  - `createRbac`: Role-Based Access Control separating `admin` (full write access) from `viewer` (read-only + CSV export).
- **Native SQLite + Migrations**
  - `DjongSQLite` powered by Node's native `node:sqlite` (`:memory:` by default, or file-backed via `DB_PATH`).
  - Idempotent migrations for `users`, `projects`, and `audit_logs`.
- **Zero-API RPC + Live SSE + Observability**
  - Schema-validated RPC actions: `projects.list`, `projects.create` (admin), `projects.delete` (admin), and `audit.list`.
  - Realtime `LiveHub` SSE broadcasts on `/__djong/live` whenever projects or audit entries change.
  - Prometheus metrics at `/__djong/metrics` via `createTelemetry()`.
  - Built-in MCP server at `/__djong/mcp` and AI manifest at `/__djong/llms.txt` via `app.enableMcp()`.
  - Built-in `/__djong/studio` and `/__djong/health`.
- **Self-Contained Dark Admin UI**
  - Reactive signals, RPC calls, live SSE feed, login/logout, project management, TOTP 2FA demo, and CSV export (`toCsv`) powered by `/__djong/client.js`.

## Quick Start

```bash
node examples/djong-admin/server.js
```

Open `http://127.0.0.1:3000` in your browser.

### Seeded Demo Accounts

| Role   | Email              | Password    | Capabilities |
| ------ | ------------------ | ----------- | ------------ |
| Admin  | `admin@djong.dev`  | `Admin123!` | Full access (create/delete projects, audit log, TOTP demo, CSV export) |
| Viewer | `viewer@djong.dev` | `Viewer123!` | Read-only (list projects, audit log, TOTP demo, CSV export; writes return `403`) |

## Configuration

| Environment Variable | Default    | Description |
| -------------------- | ---------- | ----------- |
| `PORT`               | `3000`     | HTTP port to bind when executed directly |
| `DB_PATH`            | `:memory:` | SQLite file path for persistent storage |
| `DJONG_SECRET`       | Ephemeral  | HMAC session signing & AES-256-GCM encryption secret |
| `MCP_AUTH_TOKEN`     | Unset      | Optional Bearer token required for `POST /__djong/mcp` |

## Key Endpoints

- `GET /` — Dark Admin Dashboard UI
- `POST /api/auth/login` — Authenticate and issue signed `HttpOnly` session cookie
- `POST /api/auth/logout` — Revoke current token (`jti`) and clear session cookie
- `GET /api/auth/totp/demo` — Retrieve live demo TOTP code for the signed-in user
- `POST /api/auth/totp/verify` — Verify a 6-digit RFC 6238 TOTP code
- `GET /api/export/projects.csv` — RBAC-protected CSV export
- `POST /__djong/rpc/projects.list` — List projects
- `POST /__djong/rpc/projects.create` — Create project (admin RBAC)
- `POST /__djong/rpc/projects.delete` — Delete project (admin RBAC)
- `POST /__djong/rpc/audit.list` — List audit logs
- `GET /__djong/live` — Server-Sent Events (SSE) realtime stream
- `GET /__djong/metrics` — Prometheus metrics
- `GET /__djong/health` — Health and introspection JSON
- `GET /__djong/studio` — Built-in DjongJS Studio
- `POST /__djong/mcp` — Stateless JSON-RPC 2.0 MCP server
- `GET /__djong/llms.txt` — AI-readable app manifest
