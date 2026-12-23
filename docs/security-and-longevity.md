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

---

## Enterprise Security Controls

In addition to baseline HTTP hardening, `DjongJS` ships five built-in enterprise security controls using only Node's native `node:crypto` and `node:net` modules.

### 1. SSRF Guard (`isSafeExternalUrl`)

Validate outbound URLs (such as webhook targets or user-supplied endpoints) before issuing server-side requests:

```js
import { isSafeExternalUrl } from 'djongjs';

isSafeExternalUrl('https://api.example.com/hook');      // true
isSafeExternalUrl('http://localhost:3000/admin');       // false
isSafeExternalUrl('http://10.0.0.5/internal');          // false (RFC1918)
isSafeExternalUrl('http://169.254.169.254/latest/');    // false (link-local / cloud metadata)
isSafeExternalUrl('http://[::1]/status');               // false (IPv6 loopback/private)
```

Only `http:` and `https:` schemes targeting public hosts are allowed. Loopback (`127.0.0.0/8`, `::1`), `localhost` / `*.local`, RFC1918 private networks (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`), link-local cloud metadata (`169.254.169.254` / `169.254.0.0/16`), and private/link-local/IPv4-mapped IPv6 ranges (`fc00::/7`, `fe80::/10`, `::ffff:0:0/96`) are rejected.

### 2. CSP + Per-Request Nonce & HSTS (`secureHeaders`)

Enable strict `Content-Security-Policy` with a cryptographically random per-request nonce (`ctx.cspNonce`) and `Strict-Transport-Security` (HSTS):

```js
import { secureHeaders } from 'djongjs';

app.use(secureHeaders({
  csp: true,  // generates ctx.cspNonce and sets nonce-based Content-Security-Policy
  hsts: true, // sets Strict-Transport-Security: max-age=31536000; includeSubDomains
}));

app.get('/page', (ctx) => {
  ctx.html(`<script nonce="${ctx.cspNonce}">console.log('allowed');</script>`);
});
```

You can also supply a custom CSP string containing `{nonce}` or a custom HSTS directive string.

### 3. Token Revocation (`jti`) & Brute-Force Login Lockout (`DjongAuth`, `createLoginGuard`)

Every token issued by `app.auth.signToken()` includes a unique `jti` claim. Revoke compromised or logged-out tokens immediately, and throttle repeated failed login attempts:

```js
// Token revocation by full token or jti
const token = app.auth.signToken({ sub: 'user_1' }, 3600);
app.auth.revokeToken(token);          // subsequent verifyToken(token) returns null
app.auth.isRevoked(jti);              // true

// Brute-force login lockout (default: 5 attempts, 15-minute lockout)
if (app.auth.isLockedOut(email)) {
  return ctx.json({ ok: false, error: 'Too many failed attempts' }, 429);
}
const state = app.auth.recordFailedLogin(email); // { attempts, locked, remainingAttempts, retryAfterMs }
app.auth.resetLoginAttempts(email);              // clear counter after successful login
```

A standalone `createLoginGuard({ maxAttempts, lockoutMs })` factory is also exported for custom auth flows.

### 4. Automatic Secret Redaction (`redactSecrets`)

Recursively clone objects and arrays while masking sensitive keys (`password`, `secret`, `token`, `authorization`, `cookie`, `set-cookie`, `api_key`, `apikey`, `x-api-key`, `access_token`, `refresh_token`) with `[REDACTED]` before writing to logs or telemetry:

```js
import { redactSecrets } from 'djongjs';

const safe = redactSecrets({
  user: 'alice',
  password: 'super-secret-password',
  headers: { authorization: 'Bearer tok_123', cookie: 'sid=abc' },
});
// { user: 'alice', password: '[REDACTED]', headers: { authorization: '[REDACTED]', cookie: '[REDACTED]' } }
```

### 5. Webhooks HMAC-SHA256 with Replay Window (`DjongWebhooks`)

Sign, verify, and deliver webhooks with timestamped HMAC-SHA256 signatures, constant-time comparison, a 300-second default replay window, and automatic SSRF checking on outbound delivery:

```js
import { DjongWebhooks } from 'djongjs';

const header = DjongWebhooks.sign(payload, secret); // "t=<unix>,v1=<hex>"
const valid = DjongWebhooks.verify(payload, header, secret, 300); // 300s replay tolerance

// Outbound delivery validates target URL via isSafeExternalUrl() by default
await DjongWebhooks.send('https://partner.example.com/webhooks', payload, secret);
```
