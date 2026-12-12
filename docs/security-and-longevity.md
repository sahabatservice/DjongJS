**Languages:** **English** | [Bahasa Indonesia](./id/security-and-longevity.md)

# Security & 20-Year Longevity Architecture

`DjongJS` is engineered to remain **runnable, auditable, and secure 20 years from now**.

---

## Why DjongJS Survives 20 Years

Most JavaScript frameworks break every 2–3 years due to:
1. **Dependency churn** (hundreds of transitive npm packages going unmaintained or compromised).
2. **Proprietary build pipelines** (Webpack/Babel/custom compiler lock-in).
3. **Runtime lock-in** (coupling directly to Node-specific APIs without Web Standards).

`DjongJS` avoids all three:
- **Zero External Dependencies**: Only standard ECMAScript + built-in runtime modules. No supply-chain attack surface.
- **Zero Build Step Required**: Runs directly as standard ESM (`.js` / `.mjs`) in modern runtimes and browsers.
- **Web-Standard `app.fetch(Request)` Adapter**: Your app exposes a standard `Request -> Response` handler, making it portable across Node, Deno, Bun, Cloudflare Workers, and future JS runtimes.

```js
// Works in Cloudflare Workers, Deno, Bun, or unit tests without TCP sockets:
export default {
  fetch: (request) => app.fetch(request),
};
```

---

## Defense-in-Depth Security Model

| Layer | Protection | How It Works |
| --- | --- | --- |
| **Input & Memory** | DoS Payload Limit (`maxBodyBytes`) | Rejects oversized JSON bodies (`413 Payload Too Large`, default 1 MB) |
| **JSON Parsing** | Prototype Pollution Guard | Recursively strips `__proto__`, `constructor`, and `prototype` keys |
| **RPC Validation** | Strict Schema Parsing (`s.*`) | Rejects malformed types/lengths with `400` before business logic runs |
| **XSS Prevention** | Auto-Escaping `html` Templates | Escapes `&`, `<`, `>`, `"`, `'` by default unless explicitly wrapped in `raw()` |
| **CSRF Protection** | `csrfProtection()` Middleware | Verifies `Origin` matches `Host` (or `allowedOrigins`) on state-changing requests |
| **HTTP Hardening** | `secureHeaders()` Middleware | Sets `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `COOP`, `Permissions-Policy` |
| **Abuse Control** | `rateLimit()` Middleware | Per-IP request throttling returning `429 Too Many Requests` |
| **Static Assets** | Path-Traversal Guard | Decodes raw URL paths and blocks `..` escapes with `403 Forbidden` |
| **Authentication** | `scrypt` + HMAC-SHA256 | Salted `scryptSync` password hashes + `timingSafeEqual` token verification |
| **SQLite** | Parameterized Queries | Prepared statements (`?` bindings) prevent SQL injection |

---

## Recommended Production Setup

```js
import { createApp, secureHeaders, csrfProtection, rateLimit, cors } from 'djongjs';

const app = createApp({
  name: 'Production App',
  maxBodyBytes: 512 * 1024, // 512 KB limit
  sqlitePath: './data/prod.sqlite',
});

app.use(secureHeaders());
app.use(csrfProtection());
app.use(rateLimit({ windowMs: 60_000, max: 100 }));
app.enableGracefulShutdown();
```
