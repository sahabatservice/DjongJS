/**
 * DjongAdmin — Zero-Dependency Full-Stack Enterprise Showcase Application.
 *
 * Demonstrates DjongJS's built-in security, native SQLite + migrations,
 * RBAC, Zero-API RPC, LiveHub SSE realtime updates, TOTP 2FA crypto,
 * Prometheus telemetry, MCP/llms.txt AI integration, and reactive dark UI
 * using zero external dependencies.
 *
 * Usage:
 *   node examples/djong-admin/server.js
 *
 * Environment variables:
 *   PORT           - HTTP port to listen on (default: 3000)
 *   DB_PATH        - SQLite database file path (default: ':memory:')
 *   DJONG_SECRET   - Session signing & encryption secret (ephemeral if unset)
 *   MCP_AUTH_TOKEN - Optional Bearer token for /__djong/mcp (public if unset)
 */

import { pathToFileURL } from 'node:url';
import {
  createApp,
  s,
  DjongSQLite,
  DjongAuth,
  DjongCrypto,
  createRbac,
  LiveHub,
  createTelemetry,
  toCsv,
  secureHeaders,
  csrfProtection,
  rateLimit,
  escapeHtml,
} from '../../src/index.js';

// ============================================================================
// 1. Core Application, Security & Observability Primitives
// ============================================================================

const SESSION_COOKIE = 'djong_session';
const DB_PATH = process.env.DB_PATH || ':memory:';

/**
 * Primary DjongJS application instance.
 * `autoSecurity: false` is set because we explicitly configure strict CSP + HSTS below.
 */
export const app = createApp({
  name: 'DjongAdmin',
  autoSecurity: false,
  studio: true,
  docs: true,
});

/** Authentication service with scrypt hashing, HMAC sessions, revocation, and brute-force lockout. */
export const auth = new DjongAuth(process.env.DJONG_SECRET, {
  maxAttempts: 5,
  lockoutMs: 15 * 60 * 1000,
});
app._auth = auth;

/** Native Node.js SQLite database adapter (WAL mode + idempotent migrations). */
export const db = new DjongSQLite(DB_PATH);
app._sql = db;

/** Realtime Server-Sent Events (SSE) hub mounted automatically at `/__djong/live`. */
export const liveHub = new LiveHub();
app._live = liveHub;

/** Role-Based Access Control (RBAC) policy separating `admin` and `viewer` privileges. */
export const rbac = createRbac({
  admin: ['projects.*', 'audit.read', 'export.csv'],
  viewer: ['projects.read', 'audit.read', 'export.csv'],
});

/** Built-in request tracing (`X-Request-Id`) and Prometheus metrics collector. */
export const telemetry = createTelemetry('djong_admin');

// Global middleware pipeline: observability -> strict security headers -> rate limit -> CSRF protection.
app.use(telemetry.middleware());
app.use(secureHeaders({ csp: true, hsts: true }));
app.use(
  rateLimit({
    windowMs: 60_000,
    max: 300,
  })
);
app.use(csrfProtection());

// Enable built-in Model Context Protocol (MCP) server at `/__djong/mcp` and `/__djong/llms.txt`.
app.enableMcp(
  process.env.MCP_AUTH_TOKEN
    ? { authToken: process.env.MCP_AUTH_TOKEN }
    : { allowPublic: true }
);

// ============================================================================
// 2. Database Schema Migrations & Demo Seeding
// ============================================================================

const MIGRATIONS = [
  {
    id: '001_create_users',
    sql: `
      CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        email TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        role TEXT NOT NULL CHECK(role IN ('admin', 'viewer')),
        password_hash TEXT NOT NULL,
        totp_secret_enc TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
    `,
  },
  {
    id: '002_create_projects',
    sql: `
      CREATE TABLE IF NOT EXISTS projects (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        environment TEXT NOT NULL DEFAULT 'production',
        status TEXT NOT NULL DEFAULT 'active',
        description TEXT NOT NULL DEFAULT '',
        created_by TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
    `,
  },
  {
    id: '003_create_audit_logs',
    sql: `
      CREATE TABLE IF NOT EXISTS audit_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        actor TEXT NOT NULL,
        role TEXT NOT NULL,
        action TEXT NOT NULL,
        target TEXT NOT NULL,
        details TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
      );
    `,
  },
];

/**
 * Runs idempotent schema migrations and seeds default demo accounts and sample projects.
 */
function initializeDatabase() {
  db.migrate(MIGRATIONS);

  const now = new Date().toISOString();
  const seedUsers = [
    {
      email: 'admin@djong.dev',
      name: 'Ada Admin',
      role: 'admin',
      password: 'Admin123!',
    },
    {
      email: 'viewer@djong.dev',
      name: 'Victor Viewer',
      role: 'viewer',
      password: 'Viewer123!',
    },
  ];

  for (const u of seedUsers) {
    const existing = db.get('SELECT id FROM users WHERE email = ?', [u.email]);
    if (!existing) {
      const passwordHash = auth.hashPassword(u.password);
      const totpSecret = DjongCrypto.generateTotpSecret();
      const totpSecretEnc = DjongCrypto.encrypt(totpSecret, auth.secret);
      db.run(
        `INSERT INTO users (email, name, role, password_hash, totp_secret_enc, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [u.email, u.name, u.role, passwordHash, totpSecretEnc, now]
      );
    }
  }

  const projectCount = db.get('SELECT COUNT(*) AS count FROM projects');
  if (!projectCount || projectCount.count === 0) {
    const sampleProjects = [
      {
        name: 'Core Identity Gateway',
        environment: 'production',
        status: 'active',
        description: 'Zero-dependency authentication and session verification gateway.',
        created_by: 'admin@djong.dev',
      },
      {
        name: 'Edge Telemetry Collector',
        environment: 'staging',
        status: 'active',
        description: 'Prometheus metrics ingestion and request tracing collector.',
        created_by: 'admin@djong.dev',
      },
      {
        name: 'Realtime Event Relay',
        environment: 'development',
        status: 'paused',
        description: 'Server-Sent Events fan-out service for dashboard notifications.',
        created_by: 'admin@djong.dev',
      },
    ];

    for (const p of sampleProjects) {
      db.run(
        `INSERT INTO projects (name, environment, status, description, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [p.name, p.environment, p.status, p.description, p.created_by, now]
      );
    }

    db.run(
      `INSERT INTO audit_logs (actor, role, action, target, details, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      ['system', 'system', 'system.seed', 'database', 'Initialized DjongAdmin schema and demo records', now]
    );
  }
}

initializeDatabase();

// ============================================================================
// 3. Domain Helpers (Session, Audit Logging, RBAC Guards)
// ============================================================================

/**
 * Extracts the raw session token from the `djong_session` cookie or `Authorization: Bearer` header.
 *
 * @param {object} ctx - DjongJS request context.
 * @returns {string|null} Signed session token or null.
 */
function extractSessionToken(ctx) {
  const cookies = auth.parseCookies(ctx.req);
  if (cookies[SESSION_COOKIE]) return cookies[SESSION_COOKIE];
  const authHeader = ctx.req.headers?.authorization || '';
  if (authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim() || null;
  }
  return null;
}

/**
 * Resolves and verifies the authenticated session user for the current request.
 *
 * @param {object} ctx - DjongJS request context.
 * @returns {object|null} Verified token payload or null.
 */
function getCurrentUser(ctx) {
  if (ctx.user) return ctx.user;
  const token = extractSessionToken(ctx);
  return token ? auth.verifyToken(token) : null;
}

/**
 * Asserts that the caller is authenticated and holds the requested RBAC permission.
 * Throws an HTTP-aware error (`401` or `403`) on failure for seamless RPC error handling.
 *
 * @param {object} ctx - DjongJS request context.
 * @param {string} permission - Required permission key (e.g., `'projects.create'`).
 * @returns {object} Authenticated user session payload.
 */
function assertPermission(ctx, permission) {
  const user = getCurrentUser(ctx);
  if (!user) {
    throw Object.assign(new Error('Unauthorized: valid session required'), { statusCode: 401 });
  }
  if (!rbac.can(user.role, permission)) {
    throw Object.assign(new Error(`Forbidden: role "${user.role}" lacks "${permission}"`), {
      statusCode: 403,
    });
  }
  return user;
}

/**
 * Inserts an audit log entry into SQLite and broadcasts it to connected SSE clients.
 *
 * @param {string} actor - Actor email or `'system'`.
 * @param {string} role - Actor role.
 * @param {string} action - Action identifier (e.g., `'projects.create'`).
 * @param {string} target - Affected resource label.
 * @param {string} [details=''] - Additional human-readable context.
 * @returns {object} Persisted audit log row.
 */
function recordAudit(actor, role, action, target, details = '') {
  const createdAt = new Date().toISOString();
  const info = db.run(
    `INSERT INTO audit_logs (actor, role, action, target, details, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [actor, role, action, target, details, createdAt]
  );
  const entry = {
    id: Number(info.lastInsertRowid),
    actor,
    role,
    action,
    target,
    details,
    created_at: createdAt,
  };
  app.live.broadcast('audit', entry);
  return entry;
}

// ============================================================================
// 4. Authentication, TOTP 2FA Demo, Metrics & CSV Export Routes
// ============================================================================

const loginSchema = s.object({
  email: s.string().email(),
  password: s.string().min(1).max(128),
  totpCode: s.string().optional(),
});

const totpVerifySchema = s.object({
  code: s.string().min(6).max(8),
});

/**
 * POST /api/auth/login
 * Verifies credentials with brute-force lockout, optional TOTP check, and sets an HttpOnly session cookie.
 */
app.post('/api/auth/login', (ctx) => {
  const { email, password, totpCode } = ctx.validate(loginSchema);
  const normalizedEmail = email.trim().toLowerCase();

  if (auth.isLockedOut(normalizedEmail)) {
    ctx.json(
      { ok: false, error: 'Account temporarily locked due to repeated failed login attempts.' },
      429
    );
    return;
  }

  const user = db.get('SELECT * FROM users WHERE email = ?', [normalizedEmail]);
  if (!user || !auth.verifyPassword(password, user.password_hash)) {
    const state = auth.recordFailedLogin(normalizedEmail);
    recordAudit(
      normalizedEmail,
      'anonymous',
      'auth.login_failed',
      normalizedEmail,
      `Attempt ${state.attempts}; locked=${state.locked}`
    );
    ctx.json(
      {
        ok: false,
        error: state.locked
          ? 'Too many failed login attempts. Account is temporarily locked.'
          : `Invalid email or password (${state.remainingAttempts} attempts remaining).`,
      },
      state.locked ? 429 : 401
    );
    return;
  }

  if (totpCode && totpCode.trim()) {
    const secret = DjongCrypto.decrypt(user.totp_secret_enc, auth.secret);
    if (!DjongCrypto.verifyTotp(secret, totpCode.trim())) {
      ctx.json({ ok: false, error: 'Invalid TOTP 2FA verification code.' }, 401);
      return;
    }
  }

  auth.resetLoginAttempts(normalizedEmail);
  const sessionPayload = {
    sub: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
  };
  const cookieHeader = auth.sessionCookie(SESSION_COOKIE, sessionPayload, { maxAge: 86400 });
  ctx.setCookie(cookieHeader);

  recordAudit(user.email, user.role, 'auth.login', user.email, 'Session issued');

  ctx.json({
    ok: true,
    user: sessionPayload,
  });
});

/**
 * POST /api/auth/logout
 * Revokes the current signed session token (`jti`) and clears the session cookie.
 */
app.post('/api/auth/logout', (ctx) => {
  const token = extractSessionToken(ctx);
  const user = token ? auth.verifyToken(token) : null;
  if (token) {
    auth.revokeToken(token);
  }
  ctx.clearCookie(SESSION_COOKIE);
  if (user) {
    recordAudit(user.email, user.role, 'auth.logout', user.email, 'Session token revoked');
  }
  ctx.json({ ok: true, revoked: Boolean(token) });
});

/**
 * GET /api/auth/me
 * Returns the currently authenticated user session or `null`.
 */
app.get('/api/auth/me', (ctx) => {
  const user = getCurrentUser(ctx);
  if (!user) {
    ctx.json({ ok: false, user: null }, 401);
    return;
  }
  ctx.json({
    ok: true,
    user: {
      sub: user.sub,
      email: user.email,
      name: user.name,
      role: user.role,
    },
  });
});

/**
 * GET /api/auth/totp/demo
 * Decrypts the authenticated user's TOTP secret and returns a live 6-digit RFC 6238 code for interactive 2FA testing.
 */
app.get('/api/auth/totp/demo', (ctx) => {
  const session = getCurrentUser(ctx);
  if (!session) {
    ctx.json({ ok: false, error: 'Unauthorized' }, 401);
    return;
  }
  const user = db.get('SELECT email, totp_secret_enc FROM users WHERE email = ?', [session.email]);
  if (!user) {
    ctx.json({ ok: false, error: 'User not found' }, 404);
    return;
  }
  const secret = DjongCrypto.decrypt(user.totp_secret_enc, auth.secret);
  const nowMs = Date.now();
  const currentCode = DjongCrypto.generateTotp(secret, nowMs);
  const secondsRemaining = 30 - (Math.floor(nowMs / 1000) % 30);

  ctx.json({
    ok: true,
    secret,
    currentCode,
    secondsRemaining,
    otpauthUri: `otpauth://totp/DjongAdmin:${encodeURIComponent(user.email)}?secret=${secret}&issuer=DjongAdmin`,
  });
});

/**
 * POST /api/auth/totp/verify
 * Verifies a 6-digit TOTP code against the authenticated user's encrypted Base32 secret.
 */
app.post('/api/auth/totp/verify', (ctx) => {
  const session = getCurrentUser(ctx);
  if (!session) {
    ctx.json({ ok: false, error: 'Unauthorized' }, 401);
    return;
  }
  const { code } = ctx.validate(totpVerifySchema);
  const user = db.get('SELECT email, role, totp_secret_enc FROM users WHERE email = ?', [
    session.email,
  ]);
  if (!user) {
    ctx.json({ ok: false, error: 'User not found' }, 404);
    return;
  }
  const secret = DjongCrypto.decrypt(user.totp_secret_enc, auth.secret);
  const valid = DjongCrypto.verifyTotp(secret, code);

  recordAudit(
    user.email,
    user.role,
    'auth.totp_verify',
    user.email,
    valid ? 'TOTP verification succeeded' : 'TOTP verification failed'
  );

  if (!valid) {
    ctx.json({ ok: false, verified: false, error: 'Invalid or expired TOTP code.' }, 400);
    return;
  }
  ctx.json({ ok: true, verified: true });
});

/**
 * GET /api/export/projects.csv
 * RBAC-protected CSV export of all projects with RFC 4180 escaping and formula-injection defense.
 */
app.get('/api/export/projects.csv', rbac.requirePermission('export.csv'), (ctx) => {
  const rows = db.query(
    'SELECT id, name, environment, status, description, created_by, created_at FROM projects ORDER BY id DESC'
  );
  const csv = toCsv(rows, [
    'id',
    'name',
    'environment',
    'status',
    'description',
    'created_by',
    'created_at',
  ]);
  ctx.res.writeHead(200, {
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': 'attachment; filename="djong-projects.csv"',
  });
  ctx.res.end(csv);
});

/**
 * GET /__djong/metrics
 * Exposes live Prometheus text-format telemetry metrics.
 */
app.get('/__djong/metrics', (ctx) => {
  ctx.res.writeHead(200, {
    'Content-Type': 'text/plain; version=0.0.4; charset=utf-8',
  });
  ctx.res.end(telemetry.toPrometheus());
});

// ============================================================================
// 5. Zero-API RPC Actions (Exposed at /__djong/rpc/<action> & MCP Tools)
// ============================================================================

app.action('projects.list', (_input, ctx) => {
  assertPermission(ctx, 'projects.read');
  return db.query(
    'SELECT id, name, environment, status, description, created_by, created_at FROM projects ORDER BY id DESC'
  );
});

app.action(
  'projects.create',
  s.object({
    name: s.string().min(2).max(80),
    environment: s.enum(['production', 'staging', 'development']).default('production'),
    status: s.enum(['active', 'paused', 'archived']).default('active'),
    description: s.string().max(240).default(''),
  }),
  (input, ctx) => {
    const user = assertPermission(ctx, 'projects.create');
    const createdAt = new Date().toISOString();
    const info = db.run(
      `INSERT INTO projects (name, environment, status, description, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        input.name.trim(),
        input.environment,
        input.status,
        (input.description || '').trim(),
        user.email,
        createdAt,
      ]
    );
    const project = db.get('SELECT * FROM projects WHERE id = ?', [Number(info.lastInsertRowid)]);
    recordAudit(
      user.email,
      user.role,
      'projects.create',
      project.name,
      `Created project #${project.id} (${project.environment}/${project.status})`
    );
    app.live.broadcast('projects', { type: 'created', project });
    return project;
  }
);

app.action(
  'projects.delete',
  s.object({
    id: s.number().int().min(1),
  }),
  (input, ctx) => {
    const user = assertPermission(ctx, 'projects.delete');
    const existing = db.get('SELECT * FROM projects WHERE id = ?', [input.id]);
    if (!existing) {
      throw Object.assign(new Error(`Project #${input.id} not found`), { statusCode: 404 });
    }
    db.run('DELETE FROM projects WHERE id = ?', [input.id]);
    recordAudit(
      user.email,
      user.role,
      'projects.delete',
      existing.name,
      `Deleted project #${existing.id}`
    );
    app.live.broadcast('projects', { type: 'deleted', id: existing.id, name: existing.name });
    return { deleted: true, id: existing.id };
  }
);

app.action('audit.list', (_input, ctx) => {
  assertPermission(ctx, 'audit.read');
  return db.query(
    'SELECT id, actor, role, action, target, details, created_at FROM audit_logs ORDER BY id DESC LIMIT 30'
  );
});

// ============================================================================
// 6. Self-Contained Dark Admin Dashboard UI (CSP Nonce-Compliant)
// ============================================================================

/**
 * Renders the DjongAdmin dashboard HTML using the per-request CSP nonce (`ctx.cspNonce`)
 * so inline styles and module scripts pass strict Content-Security-Policy enforcement.
 *
 * @param {string} nonce - Cryptographic CSP nonce generated by `secureHeaders({ csp: true })`.
 * @param {object|null} initialUser - Authenticated user session if already signed in.
 * @returns {string} Complete HTML5 document.
 */
function renderDashboardHtml(nonce, initialUser) {
  const safeNonce = escapeHtml(nonce || '');
  const safeInitialUser = JSON.stringify(initialUser || null).replace(/</g, '\\u003c');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
  <title>DjongAdmin — Enterprise Control Plane</title>
  <style nonce="${safeNonce}">
    :root {
      --bg: #0b0f17;
      --surface: #121826;
      --surface-alt: #182032;
      --border: #253047;
      --text: #e6edf7;
      --muted: #8b9bb4;
      --accent: #38bdf8;
      --accent-strong: #0284c7;
      --success: #22c55e;
      --warning: #f59e0b;
      --danger: #ef4444;
      --radius: 10px;
      --mono: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      --sans: system-ui, -apple-system, Segoe UI, Roboto, sans-serif;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: var(--sans);
      background: var(--bg);
      color: var(--text);
      line-height: 1.5;
      min-height: 100vh;
    }
    a { color: var(--accent); text-decoration: none; }
    a:hover { text-decoration: underline; }
    .topbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      padding: 14px 24px;
      background: var(--surface);
      border-bottom: 1px solid var(--border);
      position: sticky;
      top: 0;
      z-index: 10;
    }
    .brand {
      display: flex;
      align-items: center;
      gap: 10px;
      font-weight: 700;
      font-size: 16px;
      letter-spacing: 0.02em;
    }
    .brand-mark {
      width: 10px;
      height: 10px;
      border-radius: 3px;
      background: var(--accent);
      box-shadow: 0 0 12px rgba(56, 189, 248, 0.7);
    }
    .nav-links {
      display: flex;
      align-items: center;
      gap: 14px;
      font-size: 13px;
      color: var(--muted);
    }
    .nav-links a { color: var(--muted); }
    .nav-links a:hover { color: var(--text); }
    .pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 3px 10px;
      border-radius: 999px;
      font-size: 12px;
      font-weight: 600;
      background: var(--surface-alt);
      border: 1px solid var(--border);
      color: var(--muted);
    }
    .pill.live { color: var(--success); border-color: rgba(34, 197, 94, 0.35); }
    .pill.role-admin { color: var(--accent); border-color: rgba(56, 189, 248, 0.4); }
    .pill.role-viewer { color: var(--warning); border-color: rgba(245, 158, 11, 0.4); }
    .dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: currentColor;
    }
    .container {
      max-width: 1220px;
      margin: 0 auto;
      padding: 24px;
    }
    .grid-stats {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
      gap: 14px;
      margin-bottom: 20px;
    }
    .stat-card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: var(--radius);
      padding: 16px;
    }
    .stat-label {
      font-size: 12px;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: var(--muted);
    }
    .stat-value {
      font-size: 26px;
      font-weight: 700;
      margin-top: 4px;
    }
    .layout {
      display: grid;
      grid-template-columns: 1.55fr 1fr;
      gap: 20px;
    }
    @media (max-width: 920px) {
      .layout { grid-template-columns: 1fr; }
    }
    .card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: var(--radius);
      padding: 18px;
      margin-bottom: 20px;
    }
    .card-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      margin-bottom: 14px;
    }
    .card-title {
      margin: 0;
      font-size: 15px;
      font-weight: 600;
    }
    .muted { color: var(--muted); font-size: 13px; }
    .form-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 10px;
      margin-bottom: 12px;
    }
    .form-full { grid-column: 1 / -1; }
    label {
      display: block;
      font-size: 12px;
      color: var(--muted);
      margin-bottom: 4px;
    }
    input, select {
      width: 100%;
      padding: 9px 11px;
      background: var(--bg);
      color: var(--text);
      border: 1px solid var(--border);
      border-radius: 7px;
      font-size: 13px;
      font-family: inherit;
    }
    input:focus, select:focus {
      outline: none;
      border-color: var(--accent);
    }
    .btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      padding: 8px 14px;
      border-radius: 7px;
      border: 1px solid var(--border);
      background: var(--surface-alt);
      color: var(--text);
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
    }
    .btn:hover:not(:disabled) { border-color: var(--accent); }
    .btn:disabled { opacity: 0.45; cursor: not-allowed; }
    .btn-primary {
      background: var(--accent-strong);
      border-color: var(--accent);
      color: #ffffff;
    }
    .btn-primary:hover:not(:disabled) { background: #0369a1; }
    .btn-danger {
      background: rgba(239, 68, 68, 0.14);
      border-color: rgba(239, 68, 68, 0.45);
      color: #fca5a5;
      padding: 5px 10px;
      font-size: 12px;
    }
    .btn-danger:hover:not(:disabled) { background: rgba(239, 68, 68, 0.25); }
    .row-actions { display: flex; gap: 8px; flex-wrap: wrap; }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 13px;
    }
    th, td {
      text-align: left;
      padding: 10px 8px;
      border-bottom: 1px solid var(--border);
      vertical-align: top;
    }
    th {
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: var(--muted);
    }
    .badge {
      display: inline-block;
      padding: 2px 8px;
      border-radius: 5px;
      font-size: 11px;
      font-weight: 600;
      text-transform: uppercase;
      background: var(--surface-alt);
      border: 1px solid var(--border);
    }
    .badge.active { color: var(--success); border-color: rgba(34, 197, 94, 0.35); }
    .badge.paused { color: var(--warning); border-color: rgba(245, 158, 11, 0.35); }
    .badge.archived { color: var(--muted); }
    .feed {
      list-style: none;
      margin: 0;
      padding: 0;
      max-height: 360px;
      overflow-y: auto;
    }
    .feed li {
      padding: 10px 0;
      border-bottom: 1px solid var(--border);
      font-size: 12.5px;
    }
    .feed li:last-child { border-bottom: none; }
    .mono { font-family: var(--mono); font-size: 12px; }
    .alert {
      padding: 10px 12px;
      border-radius: 7px;
      font-size: 13px;
      margin-bottom: 12px;
      border: 1px solid var(--border);
      background: var(--surface-alt);
    }
    .alert.error {
      border-color: rgba(239, 68, 68, 0.5);
      background: rgba(239, 68, 68, 0.12);
      color: #fecaca;
    }
    .alert.success {
      border-color: rgba(34, 197, 94, 0.5);
      background: rgba(34, 197, 94, 0.12);
      color: #bbf7d0;
    }
    .auth-shell {
      max-width: 440px;
      margin: 56px auto;
    }
    .totp-box {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 10px 12px;
      background: var(--bg);
      border: 1px solid var(--border);
      border-radius: 7px;
      margin-bottom: 10px;
    }
    .totp-code {
      font-family: var(--mono);
      font-size: 20px;
      font-weight: 700;
      letter-spacing: 0.18em;
      color: var(--accent);
    }
    .hidden { display: none !important; }
  </style>
</head>
<body>
  <header class="topbar">
    <div class="brand">
      <span class="brand-mark"></span>
      <span>DjongAdmin</span>
      <span class="pill" id="sse-pill"><span class="dot"></span><span id="sse-label">SSE Idle</span></span>
    </div>
    <nav class="nav-links">
      <a href="/__djong/studio" target="_blank" rel="noreferrer">Studio</a>
      <a href="/__djong/metrics" target="_blank" rel="noreferrer">Metrics</a>
      <a href="/__djong/health" target="_blank" rel="noreferrer">Health</a>
      <a href="/__djong/llms.txt" target="_blank" rel="noreferrer">llms.txt</a>
      <span id="user-badge" class="pill hidden"></span>
      <button id="logout-btn" class="btn hidden" type="button">Sign Out</button>
    </nav>
  </header>

  <main class="container">
    <section id="login-view" class="auth-shell card hidden">
      <div class="card-header">
        <h1 class="card-title">Sign in to DjongAdmin</h1>
        <span class="pill">Zero-Dep Auth</span>
      </div>
      <p class="muted">
        Authenticate with a seeded demo account to inspect RBAC permissions, Zero-API RPC,
        native SQLite persistence, and live SSE broadcasts.
      </p>
      <div id="login-alert" class="alert hidden"></div>
      <form id="login-form">
        <div class="form-grid">
          <div class="form-full">
            <label for="login-email">Email</label>
            <input id="login-email" type="email" required autocomplete="username" value="admin@djong.dev" />
          </div>
          <div class="form-full">
            <label for="login-password">Password</label>
            <input id="login-password" type="password" required autocomplete="current-password" value="Admin123!" />
          </div>
        </div>
        <div class="row-actions">
          <button class="btn btn-primary" type="submit">Sign In</button>
          <button class="btn" id="fill-admin" type="button">Use Admin</button>
          <button class="btn" id="fill-viewer" type="button">Use Viewer</button>
        </div>
      </form>
    </section>

    <section id="dashboard-view" class="hidden">
      <div class="grid-stats">
        <div class="stat-card">
          <div class="stat-label">Total Projects</div>
          <div class="stat-value" id="stat-projects">0</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">Active Services</div>
          <div class="stat-value" id="stat-active">0</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">Audit Events</div>
          <div class="stat-value" id="stat-audits">0</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">RBAC Access</div>
          <div class="stat-value" id="stat-role">-</div>
        </div>
      </div>

      <div id="global-alert" class="alert hidden"></div>

      <div class="layout">
        <div>
          <div class="card">
            <div class="card-header">
              <h2 class="card-title">Create Project (RPC: projects.create)</h2>
              <span class="pill" id="rbac-hint">Admin Required</span>
            </div>
            <form id="project-form">
              <div class="form-grid">
                <div>
                  <label for="proj-name">Project Name</label>
                  <input id="proj-name" type="text" required minlength="2" maxlength="80" placeholder="Billing API" />
                </div>
                <div>
                  <label for="proj-env">Environment</label>
                  <select id="proj-env">
                    <option value="production">production</option>
                    <option value="staging">staging</option>
                    <option value="development">development</option>
                  </select>
                </div>
                <div>
                  <label for="proj-status">Status</label>
                  <select id="proj-status">
                    <option value="active">active</option>
                    <option value="paused">paused</option>
                    <option value="archived">archived</option>
                  </select>
                </div>
                <div>
                  <label for="proj-desc">Description</label>
                  <input id="proj-desc" type="text" maxlength="240" placeholder="Short service summary" />
                </div>
              </div>
              <div class="row-actions">
                <button class="btn btn-primary" id="create-btn" type="submit">Create Project</button>
                <a class="btn" href="/api/export/projects.csv" download="djong-projects.csv">Export CSV</a>
                <button class="btn" id="refresh-btn" type="button">Refresh</button>
              </div>
            </form>
          </div>

          <div class="card">
            <div class="card-header">
              <h2 class="card-title">Projects Directory (SQLite + Live SSE)</h2>
              <span class="muted mono">/__djong/rpc/projects.list</span>
            </div>
            <table>
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Project</th>
                  <th>Env</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody id="projects-tbody"></tbody>
            </table>
          </div>
        </div>

        <div>
          <div class="card">
            <div class="card-header">
              <h2 class="card-title">TOTP 2FA Verification Demo</h2>
              <span class="pill">RFC 6238</span>
            </div>
            <p class="muted">
              Secret is encrypted at rest with AES-256-GCM (<span class="mono">DjongCrypto</span>).
            </p>
            <div class="totp-box">
              <div>
                <div class="muted">Current Demo Code</div>
                <div class="totp-code" id="totp-demo-code">------</div>
              </div>
              <button class="btn" id="totp-refresh-btn" type="button">Load Code</button>
            </div>
            <div id="totp-alert" class="alert hidden"></div>
            <form id="totp-form">
              <div class="row-actions">
                <input id="totp-input" type="text" inputmode="numeric" maxlength="6" placeholder="Enter 6-digit code" />
                <button class="btn btn-primary" type="submit">Verify 2FA</button>
              </div>
            </form>
          </div>

          <div class="card">
            <div class="card-header">
              <h2 class="card-title">Live Audit &amp; SSE Feed</h2>
              <span class="muted mono">/__djong/live</span>
            </div>
            <ul class="feed" id="audit-feed"></ul>
          </div>
        </div>
      </div>
    </section>
  </main>

  <script type="module" nonce="${safeNonce}">
    import { signal, effect, call, live, htmlEscape } from '/__djong/client.js';

    const currentUser = signal(${safeInitialUser});
    const projects = signal([]);
    const audits = signal([]);
    const sseConnected = signal(false);

    const loginView = document.getElementById('login-view');
    const dashboardView = document.getElementById('dashboard-view');
    const userBadge = document.getElementById('user-badge');
    const logoutBtn = document.getElementById('logout-btn');
    const ssePill = document.getElementById('sse-pill');
    const sseLabel = document.getElementById('sse-label');
    const loginAlert = document.getElementById('login-alert');
    const globalAlert = document.getElementById('global-alert');
    const totpAlert = document.getElementById('totp-alert');

    function showAlert(el, message, kind = 'error') {
      if (!message) {
        el.className = 'alert hidden';
        el.textContent = '';
        return;
      }
      el.className = 'alert ' + kind;
      el.textContent = message;
    }

    async function loadDashboardData() {
      try {
        const [projRows, auditRows] = await Promise.all([
          call('projects.list'),
          call('audit.list'),
        ]);
        projects.value = projRows;
        audits.value = auditRows;
        showAlert(globalAlert, '');
      } catch (err) {
        showAlert(globalAlert, err.message, 'error');
      }
    }

    async function loadTotpDemo() {
      try {
        const res = await fetch('/api/auth/totp/demo');
        const data = await res.json();
        if (res.ok && data.ok) {
          document.getElementById('totp-demo-code').textContent = data.currentCode;
          document.getElementById('totp-input').value = data.currentCode;
        }
      } catch {
        // Ignore transient UI errors during demo code refresh
      }
    }

    let sseInitialized = false;
    function connectLiveStream() {
      if (sseInitialized) return;
      sseInitialized = true;
      live('projects', (evt) => {
        sseConnected.value = true;
        if (evt.type === 'created' && evt.project) {
          const exists = projects.peek().some((p) => p.id === evt.project.id);
          if (!exists) projects.value = [evt.project, ...projects.peek()];
        } else if (evt.type === 'deleted') {
          projects.value = projects.peek().filter((p) => p.id !== evt.id);
        }
      });
      live('audit', (entry) => {
        sseConnected.value = true;
        const exists = audits.peek().some((a) => a.id === entry.id);
        if (!exists) audits.value = [entry, ...audits.peek()].slice(0, 30);
      });
      sseConnected.value = true;
    }

    effect(() => {
      const user = currentUser.value;
      if (!user) {
        loginView.classList.remove('hidden');
        dashboardView.classList.add('hidden');
        userBadge.classList.add('hidden');
        logoutBtn.classList.add('hidden');
        return;
      }
      loginView.classList.add('hidden');
      dashboardView.classList.remove('hidden');
      userBadge.classList.remove('hidden');
      logoutBtn.classList.remove('hidden');
      userBadge.className = 'pill role-' + user.role;
      userBadge.textContent = user.email + ' (' + user.role + ')';
      document.getElementById('stat-role').textContent = user.role.toUpperCase();

      const isAdmin = user.role === 'admin';
      document.getElementById('create-btn').disabled = !isAdmin;
      document.getElementById('rbac-hint').textContent = isAdmin
        ? 'Admin Write Access'
        : 'Read-Only (Viewer)';
    });

    effect(() => {
      const connected = sseConnected.value;
      ssePill.className = connected ? 'pill live' : 'pill';
      sseLabel.textContent = connected ? 'SSE Connected' : 'SSE Idle';
    });

    effect(() => {
      const rows = projects.value;
      const user = currentUser.value;
      const isAdmin = user?.role === 'admin';
      document.getElementById('stat-projects').textContent = String(rows.length);
      document.getElementById('stat-active').textContent = String(
        rows.filter((p) => p.status === 'active').length
      );
      const tbody = document.getElementById('projects-tbody');
      if (!rows.length) {
        tbody.innerHTML = '<tr><td colspan="5" class="muted">No projects found.</td></tr>';
        return;
      }
      tbody.innerHTML = rows
        .map(
          (p) =>
            '<tr>' +
            '<td class="mono">#' + htmlEscape(p.id) + '</td>' +
            '<td><strong>' + htmlEscape(p.name) + '</strong><div class="muted">' + htmlEscape(p.description || '') + '</div></td>' +
            '<td class="mono">' + htmlEscape(p.environment) + '</td>' +
            '<td><span class="badge ' + htmlEscape(p.status) + '">' + htmlEscape(p.status) + '</span></td>' +
            '<td><button class="btn btn-danger" data-delete-id="' + htmlEscape(p.id) + '"' + (isAdmin ? '' : ' disabled') + '>Delete</button></td>' +
            '</tr>'
        )
        .join('');
    });

    effect(() => {
      const list = audits.value;
      document.getElementById('stat-audits').textContent = String(list.length);
      const feed = document.getElementById('audit-feed');
      if (!list.length) {
        feed.innerHTML = '<li class="muted">No audit events recorded yet.</li>';
        return;
      }
      feed.innerHTML = list
        .map(
          (a) =>
            '<li>' +
            '<div><span class="mono">' + htmlEscape(a.action) + '</span> &mdash; <strong>' + htmlEscape(a.target) + '</strong></div>' +
            '<div class="muted">' + htmlEscape(a.actor) + ' (' + htmlEscape(a.role) + ') &middot; ' + htmlEscape(a.details || '') + '</div>' +
            '</li>'
        )
        .join('');
    });

    document.getElementById('fill-admin').addEventListener('click', () => {
      document.getElementById('login-email').value = 'admin@djong.dev';
      document.getElementById('login-password').value = 'Admin123!';
    });

    document.getElementById('fill-viewer').addEventListener('click', () => {
      document.getElementById('login-email').value = 'viewer@djong.dev';
      document.getElementById('login-password').value = 'Viewer123!';
    });

    document.getElementById('login-form').addEventListener('submit', async (evt) => {
      evt.preventDefault();
      showAlert(loginAlert, '');
      const email = document.getElementById('login-email').value;
      const password = document.getElementById('login-password').value;
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        showAlert(loginAlert, data.error || 'Login failed', 'error');
        return;
      }
      currentUser.value = data.user;
      connectLiveStream();
      await loadDashboardData();
      await loadTotpDemo();
    });

    logoutBtn.addEventListener('click', async () => {
      await fetch('/api/auth/logout', { method: 'POST' });
      currentUser.value = null;
      projects.value = [];
      audits.value = [];
      showAlert(totpAlert, '');
    });

    document.getElementById('project-form').addEventListener('submit', async (evt) => {
      evt.preventDefault();
      try {
        await call('projects.create', {
          name: document.getElementById('proj-name').value,
          environment: document.getElementById('proj-env').value,
          status: document.getElementById('proj-status').value,
          description: document.getElementById('proj-desc').value,
        });
        document.getElementById('proj-name').value = '';
        document.getElementById('proj-desc').value = '';
        showAlert(globalAlert, 'Project created and broadcasted via SSE.', 'success');
        await loadDashboardData();
      } catch (err) {
        showAlert(globalAlert, err.message, 'error');
      }
    });

    document.getElementById('projects-tbody').addEventListener('click', async (evt) => {
      const btn = evt.target.closest('button[data-delete-id]');
      if (!btn) return;
      const id = Number(btn.getAttribute('data-delete-id'));
      try {
        await call('projects.delete', { id });
        showAlert(globalAlert, 'Project #' + id + ' deleted.', 'success');
        await loadDashboardData();
      } catch (err) {
        showAlert(globalAlert, err.message, 'error');
      }
    });

    document.getElementById('refresh-btn').addEventListener('click', loadDashboardData);
    document.getElementById('totp-refresh-btn').addEventListener('click', loadTotpDemo);

    document.getElementById('totp-form').addEventListener('submit', async (evt) => {
      evt.preventDefault();
      const code = document.getElementById('totp-input').value.trim();
      const res = await fetch('/api/auth/totp/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code }),
      });
      const data = await res.json();
      if (res.ok && data.verified) {
        showAlert(totpAlert, 'TOTP 2FA code verified successfully.', 'success');
        await loadDashboardData();
      } else {
        showAlert(totpAlert, data.error || 'Verification failed.', 'error');
      }
    });

    if (currentUser.peek()) {
      connectLiveStream();
      loadDashboardData();
      loadTotpDemo();
    }
  </script>
</body>
</html>`;
}

/**
 * GET /
 * Serves the self-contained dark admin dashboard UI with CSP nonce support.
 */
app.get('/', (ctx) => {
  const user = getCurrentUser(ctx);
  const safeUser = user
    ? { sub: user.sub, email: user.email, name: user.name, role: user.role }
    : null;
  ctx.html(renderDashboardHtml(ctx.cspNonce, safeUser));
});

// ============================================================================
// 7. Direct Execution Entrypoint (Exported `app` stays unbound when imported)
// ============================================================================

const isDirectRun =
  Boolean(process.argv[1]) && pathToFileURL(process.argv[1]).href === import.meta.url;

if (isDirectRun) {
  const port = Number(process.env.PORT || 3000);
  app.enableGracefulShutdown();
  const info = await app.listen(port);
  console.log(`[DjongAdmin] Server listening at ${info.url}`);
  console.log(`[DjongAdmin] Studio:  ${info.url}/__djong/studio`);
  console.log(`[DjongAdmin] Metrics: ${info.url}/__djong/metrics`);
  console.log(`[DjongAdmin] Health:  ${info.url}/__djong/health`);
  console.log(`[DjongAdmin] MCP:     ${info.url}/__djong/mcp`);
  console.log(`[DjongAdmin] Demo Admin:  admin@djong.dev / Admin123!`);
  console.log(`[DjongAdmin] Demo Viewer: viewer@djong.dev / Viewer123!`);
}

export default app;
