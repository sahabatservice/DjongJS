**Languages:** **English** | [Bahasa Indonesia](./id/getting-started.md)

# Getting Started with DjongJS

[![npm](https://img.shields.io/npm/v/djongjs?style=flat-square&color=CB3837)](https://www.npmjs.com/package/djongjs)

`DjongJS` is a zero-dependency, batteries-included full-stack reactive JavaScript framework built for **Node.js >= 22.0.0**.

## Requirements

- **Node.js 22.0.0 or newer** (uses native `fetch`, `node:crypto`, `node:test`, `node:sqlite`, and `--watch`).
- **0 external dependencies** — no `node_modules` bloat.

## Installation

Install `djongjs` from [npm](https://www.npmjs.com/package/djongjs) or scaffold a new application directly:

```bash
npm install djongjs
```

```bash
npx create-djong my-app --lang js
```

---

## 1. Scaffold a New Project

```bash
node ./bin/djong.js create my-app
cd my-app
```

Generated structure:

```text
my-app/
├── app.js          # App entry point (server, middlewares, route loader)
├── package.json    # Project metadata & scripts
└── routes/
    └── index.js    # Home route (GET /)
```

---

## 2. Run in Development Mode

```bash
node ./bin/djong.js dev app.js
```

`djong dev` uses Node's native `--watch` mode so edits to your routes, actions, or server restart automatically.

---

## 3. CLI Reference

| Command | Description | Example |
| --- | --- | --- |
| `djong create <dir>` | Scaffold a new DjongJS project | `djong create blog-app` |
| `djong dev <entry>` | Start dev server with hot file watching | `djong dev app.js` |
| `djong start <entry>` | Start production server (`DJONG_ENV=production`) | `djong start app.js` |
| `djong routes <entry>` | Print all registered routes, RPC actions, and crons | `djong routes app.js` |
| `djong codegen <entry>` | Generate `djong.d.ts` TypeScript types from RPC | `djong codegen app.js` |
| `djong make:route <name>` | Generate route file in `./routes/` | `djong make:route users` |
| `djong make:model <name>` | Generate SQLite model in `./models/` | `djong make:model user` |
| `djong make:controller <name>` | Generate REST controller in `./controllers/` | `djong make:controller user` |
| `djong make:view <name>` | Generate XSS-safe view in `./views/` | `djong make:view home` |
| `djong make:module <name>` | Generate plug/unplug module in `./modules/` | `djong make:module blog` |
| `djong make:middleware <n>` | Generate middleware in `./middlewares/` | `djong make:middleware auth` |
| `djong make:plugin <name>` | Generate reusable plugin in `./plugins/` | `djong make:plugin audit` |
| `djong make:test <name>` | Generate test file in `./tests/` | `djong make:test users` |
| `djong build:docs` | Build static GitHub Pages docs & playground | `djong build:docs` |
| `djong secret [bytes]` | Generate secure `DJONG_SECRET` hex token | `djong secret 32` |
| `djong doctor [entry]` | Run Node, secret, and app health checks | `djong doctor app.js` |
| `djong info` | Print Node.js, OS, and CPU diagnostics | `djong info` |
| `djong test` | Discover and run all `tests/*.test.js` via `node --test` | `djong test` |

---

## 4. Built-in Diagnostic Endpoints

Every `DjongApp` automatically exposes:

- `GET /__djong/health` — Returns app name, uptime, routes, RPC actions, and cron jobs in JSON.
- `GET /__djong/client.js` — Serves the zero-dependency browser runtime (`signal`, `computed`, `effect`, `call`, `callOffline`, `live`).
- `GET /__djong/live` — Server-Sent Events (SSE) stream for realtime updates.
- `POST /__djong/rpc/:actionName` — Automatic endpoint for all `app.action()` handlers.

---

## Installation by Operating System

### Windows (PowerShell)
```powershell
winget install OpenJS.NodeJS.LTS
git clone https://github.com/sahabatservice/DjongJS.git
cd DjongJS
node ./bin/djong.js doctor
node ./bin/djong.js test
```

### macOS (Homebrew)
```bash
brew install node@22
git clone https://github.com/sahabatservice/DjongJS.git
cd DjongJS
node ./bin/djong.js doctor
node ./bin/djong.js test
```

### Linux (Ubuntu / Debian)
```bash
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt-get install -y nodejs git
git clone https://github.com/sahabatservice/DjongJS.git
cd DjongJS
node ./bin/djong.js doctor
node ./bin/djong.js test
```
