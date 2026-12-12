import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp, s } from '../../src/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * DjongJS authentication and SQLite starter application instance.
 * Configures session signing, default security middleware, migrations, and auth RPC actions.
 */
export const app = createApp({
  name: 'DjongJS Auth + SQLite Starter',
  sqlitePath: path.join(__dirname, 'auth.sqlite'),
  // Fallback secret is strictly for local development; override via DJONG_SECRET in production
  secret: process.env.DJONG_SECRET || 'dev-only-secret-change-in-prod',
});

// Enable default security headers, session parsing, and tighter rate limits for auth
await app.useDefaults({ rateLimit: { max: 100 } });

// Run idempotent SQLite schema migrations on startup
app.sql.migrate([
  {
    id: '001_create_users',
    sql: `CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL
    );`,
  },
]);

app.action(
  'auth.register',
  s.object({
    name: s.string().min(2).max(60),
    email: s.string().email(),
    password: s.string().min(6),
  }),
  async (input, ctx) => {
    const existing = ctx.sql.get('SELECT id FROM users WHERE email = ?', [input.email]);
    if (existing) {
      // Return HTTP 409 Conflict when an account already exists for this email
      throw Object.assign(new Error('Email already registered'), { statusCode: 409 });
    }
    // Hash password with per-user salt before storage; never store plaintext passwords
    const passwordHash = ctx.auth.hashPassword(input.password);
    const info = ctx.sql.run(
      'INSERT INTO users (email, name, password_hash, created_at) VALUES (?, ?, ?, ?)',
      [input.email, input.name, passwordHash, new Date().toISOString()]
    );
    const userId = String(info.lastInsertRowid);
    // Issue an HTTP-only signed session cookie so registration logs the user in immediately
    ctx.setCookie(ctx.auth.sessionCookie('djong_session', { userId, email: input.email, name: input.name }));
    return { userId, email: input.email, name: input.name };
  }
);

app.action(
  'auth.login',
  s.object({
    email: s.string().email(),
    password: s.string().min(1),
  }),
  async (input, ctx) => {
    const user = ctx.sql.get('SELECT * FROM users WHERE email = ?', [input.email]);
    // Use the same generic error for missing email and wrong password to prevent user enumeration
    if (!user || !ctx.auth.verifyPassword(input.password, user.password_hash)) {
      throw Object.assign(new Error('Invalid email or password'), { statusCode: 401 });
    }
    ctx.setCookie(
      ctx.auth.sessionCookie('djong_session', {
        userId: String(user.id),
        email: user.email,
        name: user.name,
      })
    );
    return { userId: String(user.id), email: user.email, name: user.name };
  }
);

app.get('/api/me', (ctx) => {
  // Require a valid verified session cookie populated on ctx.user
  if (!ctx.user) return ctx.json({ ok: false, error: 'Not logged in' }, 401);
  ctx.json({ ok: true, user: ctx.user });
});

// SSR entry page hydrated with the current authenticated user from the session cookie
app.get('/', (ctx) => {
  ctx.page({
    title: 'DjongJS — Auth + SQLite Demo',
    initialState: { user: ctx.user },
    head: `
      <style>
        body { font-family: system-ui, sans-serif; max-width: 520px; margin: 40px auto; padding: 0 16px; background: #0f172a; color: #e2e8f0; }
        .card { background: #1e293b; padding: 16px; border-radius: 10px; margin-bottom: 16px; }
        input { width: 100%; padding: 10px; margin: 6px 0 12px; border-radius: 6px; border: 1px solid #334155; background: #0f172a; color: #f8fafc; box-sizing: border-box; }
        button { padding: 10px 16px; border-radius: 6px; border: none; background: #38bdf8; color: #0f172a; font-weight: 700; cursor: pointer; }
        pre { background: #020617; padding: 12px; border-radius: 8px; overflow-x: auto; }
      </style>
    `,
    body: `
      <h1>DjongJS Auth + SQLite</h1>
      <div class="card">
        <h3>Register</h3>
        <form id="reg-form">
          <input id="reg-name" placeholder="Name" required />
          <input id="reg-email" type="email" placeholder="Email" required />
          <input id="reg-pass" type="password" placeholder="Password (min 6)" required />
          <button type="submit">Register</button>
        </form>
      </div>
      <div class="card">
        <h3>Login</h3>
        <form id="login-form">
          <input id="login-email" type="email" placeholder="Email" required />
          <input id="login-pass" type="password" placeholder="Password" required />
          <button type="submit">Login</button>
        </form>
      </div>
      <pre id="out"></pre>
    `,
    script: `
      import { signal, effect, call, getInitialState } from '/__djong/client.js';
      const user = signal(getInitialState().user);
      const out = document.getElementById('out');

      effect(() => {
        out.textContent = user.value
          ? 'Logged in as: ' + JSON.stringify(user.value, null, 2)
          : 'Not logged in yet.';
      });

      document.getElementById('reg-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        try {
          user.value = await call('auth.register', {
            name: document.getElementById('reg-name').value,
            email: document.getElementById('reg-email').value,
            password: document.getElementById('reg-pass').value,
          });
        } catch (err) { out.textContent = 'Error: ' + err.message; }
      });

      document.getElementById('login-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        try {
          user.value = await call('auth.login', {
            email: document.getElementById('login-email').value,
            password: document.getElementById('login-pass').value,
          });
        } catch (err) { out.textContent = 'Error: ' + err.message; }
      });
    `,
  });
});

// Skip binding a port when imported solely for app/route inspection
if (process.env.DJONG_INSPECT_ONLY !== '1') {
  const info = await app.listen(Number(process.env.PORT || 3000));
  console.log(`[DjongJS] Auth + SQLite demo running at ${info.url}`);
}
