/**
 * DjongJS Example: Enterprise Security
 *
 * Demonstrates zero-dependency security primitives built into DjongJS:
 * - Hardened HTTP response headers with per-request CSP nonce and HSTS (`secureHeaders`)
 * - Outbound URL SSRF validation (`isSafeExternalUrl`)
 * - Authentication with brute-force login lockout and token revocation (`DjongAuth`)
 * - Structured request logging with automatic secret redaction (`logger` + `redactSecrets`)
 *
 * Run:
 *   node examples/enterprise-security/server.js
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createApp,
  DjongAuth,
  isSafeExternalUrl,
  logger,
  redactSecrets,
  s,
  secureHeaders,
} from '../../src/index.js';

// Disable default autoSecurity so we can explicitly configure strict CSP + HSTS headers.
export const app = createApp({
  name: 'DjongJS Enterprise Security Example',
  autoSecurity: false,
});

// Dedicated DjongAuth instance configured with tight brute-force lockout parameters for demo use.
export const auth = new DjongAuth(
  process.env.DJONG_SECRET || 'dev-enterprise-security-secret-change-me',
  {
    maxAttempts: 3,
    lockoutMs: 60_000,
  }
);

// In-memory audit log storing redacted request entries for inspection.
const auditLog = [];

// 1. Apply strict security headers (per-request CSP nonce + 1-year HSTS).
app.use(secureHeaders({ csp: true, hsts: true }));

// 2. Apply request logger with header/metadata redaction powered by redactSecrets().
app.use(
  logger(
    (line, meta) => {
      auditLog.push({ timestamp: new Date().toISOString(), line, meta });
      if (auditLog.length > 50) auditLog.shift();
      console.log(line);
    },
    {
      includeHeaders: true,
      meta: (ctx) => ({
        // Demonstrate that nested sensitive keys are automatically masked in logs.
        clientIp: ctx.req.socket?.remoteAddress || 'unknown',
        cspNoncePresent: Boolean(ctx.cspNonce),
      }),
    }
  )
);

// Seed a demo user using DjongAuth's native scrypt password hashing.
const USERS = new Map([
  [
    'admin@example.com',
    {
      id: 'usr_admin_1',
      email: 'admin@example.com',
      role: 'admin',
      passwordHash: auth.hashPassword('StrongPass!2026'),
    },
  ],
]);

// Helper to extract a Bearer token from the Authorization header.
function extractBearerToken(req) {
  const header = String(req.headers?.authorization || '');
  if (!header.startsWith('Bearer ')) return null;
  return header.slice('Bearer '.length).trim() || null;
}

const loginSchema = s.object({
  email: s.string().email(),
  password: s.string().min(1),
});

const ssrfSchema = s.object({
  url: s.string().min(1),
});

// Root index showing available endpoints and confirming the per-request CSP nonce.
app.get('/', (ctx) => {
  ctx.json({
    ok: true,
    service: app.name,
    cspNonce: ctx.cspNonce,
    endpoints: {
      login: 'POST /api/auth/login',
      me: 'GET /api/auth/me',
      logout: 'POST /api/auth/logout',
      ssrfCheck: 'POST /api/ssrf-check',
      redactPreview: 'POST /api/security/redact-preview',
      auditLog: 'GET /api/security/audit-log',
    },
  });
});

// Login endpoint with brute-force lockout protection.
app.post('/api/auth/login', (ctx) => {
  const parsed = loginSchema.parse(ctx.body || {});
  if (!parsed.ok) {
    ctx.json({ ok: false, errors: parsed.errors }, 400);
    return;
  }

  const email = parsed.value.email.toLowerCase();
  const { password } = parsed.value;

  // Reject immediately if this account is currently locked out.
  if (auth.isLockedOut(email)) {
    ctx.json(
      {
        ok: false,
        error: 'Account temporarily locked due to repeated failed login attempts.',
      },
      429
    );
    return;
  }

  const user = USERS.get(email);
  if (!user || !auth.verifyPassword(password, user.passwordHash)) {
    const state = auth.recordFailedLogin(email);
    const status = state.locked ? 429 : 401;
    ctx.json(
      {
        ok: false,
        error: state.locked ? 'Too many failed attempts; account locked.' : 'Invalid credentials.',
        attempts: state.attempts,
        remainingAttempts: state.remainingAttempts,
        retryAfterMs: state.retryAfterMs,
      },
      status
    );
    return;
  }

  // Clear failed attempt history on successful authentication.
  auth.resetLoginAttempts(email);

  const token = auth.signToken(
    { sub: user.id, email: user.email, role: user.role },
    3600
  );

  ctx.json({
    ok: true,
    token,
    user: { id: user.id, email: user.email, role: user.role },
  });
});

// Protected profile endpoint verifying signed token validity and revocation status.
app.get('/api/auth/me', (ctx) => {
  const token = extractBearerToken(ctx.req);
  const claims = token ? auth.verifyToken(token) : null;
  if (!claims) {
    ctx.json({ ok: false, error: 'Unauthorized or revoked token.' }, 401);
    return;
  }

  ctx.json({
    ok: true,
    user: {
      id: claims.sub,
      email: claims.email,
      role: claims.role,
      jti: claims.jti,
    },
  });
});

// Logout endpoint that revokes the active token by its jti claim.
app.post('/api/auth/logout', (ctx) => {
  const token = extractBearerToken(ctx.req);
  if (!token) {
    ctx.json({ ok: false, error: 'Missing Bearer token.' }, 400);
    return;
  }

  const revoked = auth.revokeToken(token);
  if (!revoked) {
    ctx.json({ ok: false, error: 'Unable to revoke malformed token.' }, 400);
    return;
  }

  ctx.json({ ok: true, message: 'Token revoked. Subsequent requests using it will be rejected.' });
});

// SSRF guard endpoint validating candidate outbound URLs before making any server-side request.
app.post('/api/ssrf-check', (ctx) => {
  const parsed = ssrfSchema.parse(ctx.body || {});
  if (!parsed.ok) {
    ctx.json({ ok: false, errors: parsed.errors }, 400);
    return;
  }

  const targetUrl = parsed.value.url;
  const safe = isSafeExternalUrl(targetUrl);
  if (!safe) {
    ctx.json(
      {
        ok: false,
        url: targetUrl,
        safe: false,
        error: 'Blocked by SSRF guard: private, loopback, metadata, or non-HTTP(S) URL.',
      },
      400
    );
    return;
  }

  ctx.json({
    ok: true,
    url: targetUrl,
    safe: true,
    message: 'URL passed SSRF validation and is safe for outbound fetch.',
  });
});

// Demonstrates direct secret redaction on arbitrary structured payloads before logging or auditing.
app.post('/api/security/redact-preview', (ctx) => {
  const sanitized = redactSecrets(ctx.body || {});
  ctx.json({
    ok: true,
    redacted: sanitized,
  });
});

// Returns recent redacted audit log entries captured by the logger middleware.
app.get('/api/security/audit-log', (ctx) => {
  ctx.json({
    ok: true,
    count: auditLog.length,
    entries: auditLog,
  });
});

// Only bind a TCP port when executed directly as the main entry script.
const isMain =
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain && process.env.DJONG_INSPECT_ONLY !== '1') {
  const info = await app.listen(Number(process.env.PORT || 3000));
  console.log(`[DjongJS] Enterprise Security example listening at ${info.url}`);
  console.log(`[DjongJS] Demo credentials: admin@example.com / StrongPass!2026`);
}
