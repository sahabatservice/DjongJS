# Contributing to DjongJS

Thank you for helping build **DjongJS** — a zero-dependency, 20-year future-proof full-stack JavaScript framework!

---

## Core Design Principles

Before writing code, keep these 4 rules in mind:

1. **Zero External Dependencies**: Do not add npm dependencies to `package.json`. Use standard ECMAScript and Node.js built-in modules (`node:http`, `node:crypto`, `node:sqlite`, `node:fs`, `node:test`, `fetch`, `URL`, `Request`, `Response`).
2. **Web Standards First**: Prefer standard `Request`/`Response`, `EventSource`, `URL`, and ESM (`.js`) so code remains portable across runtimes.
3. **Security by Default**: Validate inputs, escape HTML, bound payload sizes, guard against prototype pollution and path traversal.
4. **Keep It Simple & Readable**: Small, focused modules with clear JSDoc/docstrings.

---

## Local Setup

You only need **Node.js >= 22.0.0** (no `npm install` required):

```bash
git clone <repo-url>
cd DjongJS

# Run the entire test suite
node ./bin/djong.js test

# Run the live demo app
node ./bin/djong.js dev examples/todo-live/app.js
```

---

## Repository Structure

```text
DjongJS/
├── bin/djong.js            # CLI (create, dev, start, routes, codegen, test)
├── src/
│   ├── index.js            # Public framework exports
│   ├── core/               # App, Router, File-Router, Schema, Codegen & API Docs
│   ├── batteries/          # DB, SQLite, Auth, Live SSE, Jobs/Cron, Cache, i18n, Security, Static, AI
│   └── ui/                 # Signals, XSS-safe HTML templates, SSR, Browser client runtime
├── docs/                   # Developer documentation
├── examples/               # Sample applications
└── tests/                  # Automated test suite (node:test)
```

---

## How to Contribute

### Technical Governance

Small fixes and documentation changes use a normal pull request. Significant
public API, security-default, routing, database, plugin, or release changes
require an RFC. Copy `rfcs/0000-template.md`, follow
[GOVERNANCE.md](./GOVERNANCE.md), and open the RFC as a pull request.

### Adding a New Feature or Battery
1. Create your module in `src/batteries/` (or `src/core/`).
2. Export it from `src/index.js`.
3. Write unit + integration tests in `tests/`.
4. Document it in `docs/` and update the Feature Tracker in `README.md`.
5. Run `node ./bin/jong.js test` and ensure all tests pass with 0 failures.

### Extending via Plugins (Without Forking Core)
If your feature is domain-specific (e.g., Stripe payments, S3 uploads, custom analytics), consider publishing it as a **DjongJS Plugin** using `app.plugin()`. See [docs/plugins-and-extending.md](./docs/plugins-and-extending.md).

---

## Pull Request Checklist

- [ ] Zero external dependencies added
- [ ] Security edge cases considered (input validation, escaping, limits)
- [ ] Public API stability and semver impact documented
- [ ] All tests pass (`npm test`)
- [ ] Public entry points pass (`npm run api:check`)
- [ ] Documentation & `README.md` updated
