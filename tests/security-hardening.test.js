import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  createApp,
  rateLimit,
  csrfProtection,
  isSafeExternalUrl,
  parseMultipartBuffer,
  createTestClient,
  DjongWS,
  LiveHub,
  renderPlayground,
} from '../src/index.js';

describe('DjongJS default security hardening', () => {
  it('enables secureHeaders() automatically by default and allows autoSecurity: false', async () => {
    const app = createApp();
    app.get('/ok', (ctx) => ctx.json({ ok: true }));

    const client = createTestClient(app);
    const res = await client.get('/ok');
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(res.headers.get('x-frame-options'), 'DENY');

    const bare = createApp({ autoSecurity: false });
    bare.get('/ok', (ctx) => ctx.json({ ok: true }));
    const bareRes = await createTestClient(bare).get('/ok');
    assert.equal(bareRes.headers.get('x-content-type-options'), null);
  });

  it('bounds rateLimit() in-memory buckets via maxEntries eviction and ignores spoofed X-Forwarded-For unless trustProxy: true', async () => {
    const trusted = createApp();
    trusted.use(rateLimit({ max: 2, maxEntries: 3, windowMs: 60_000, trustProxy: true }));
    trusted.get('/ping', (ctx) => ctx.json({ pong: true }));

    const trustedClient = createTestClient(trusted);
    for (const ip of ['10.0.0.1', '10.0.0.2', '10.0.0.3', '10.0.0.4']) {
      const r = await trustedClient.get('/ping', { headers: { 'x-forwarded-for': ip } });
      assert.equal(r.status, 200);
    }

    // Default trustProxy: false -> spoofing X-Forwarded-For cannot bypass rate limit
    const strict = createApp();
    strict.use(rateLimit({ max: 1, windowMs: 60_000 }));
    strict.get('/ping', (ctx) => ctx.json({ pong: true }));
    const strictClient = createTestClient(strict);
    assert.equal((await strictClient.get('/ping', { headers: { 'x-forwarded-for': '1.1.1.1' } })).status, 200);
    assert.equal((await strictClient.get('/ping', { headers: { 'x-forwarded-for': '2.2.2.2' } })).status, 429);
  });

  it('handles malformed cookies without throwing 500 and hides studio/docs in production by default', async () => {
    const app = createApp();
    app.get('/me', (ctx) => ctx.json({ user: ctx.user }));
    const client = createTestClient(app);

    const res = await client.get('/me', { headers: { cookie: 'bad=%E0%A4%A; other=ok' } });
    assert.equal(res.status, 200);
    assert.equal(res.data.user, null);

    const prevEnv = process.env.DJONG_ENV;
    process.env.DJONG_ENV = 'production';
    try {
      const prodApp = createApp();
      const prodClient = createTestClient(prodApp);
      assert.equal((await prodClient.get('/__djong/docs')).status, 404);
      assert.equal((await prodClient.get('/__djong/studio')).status, 404);
    } finally {
      if (prevEnv === undefined) delete process.env.DJONG_ENV;
      else process.env.DJONG_ENV = prevEnv;
    }
  });

  it('blocks multipart requests exceeding maxParts limit (413)', () => {
    const boundary = 'bnd';
    const part = `--${boundary}\r\nContent-Disposition: form-data; name="a"\r\n\r\n1\r\n`;
    const buf = Buffer.from(part.repeat(5) + `--${boundary}--\r\n`);
    assert.throws(
      () => parseMultipartBuffer(buf, boundary, 1024 * 1024, 3),
      /exceeds max parts limit/
    );
  });

  it('defaults session cookies to Secure in production', () => {
    const app = createApp({ secret: 'security-test-secret' });
    const previous = process.env.DJONG_ENV;
    process.env.DJONG_ENV = 'production';
    try {
      const cookie = app.auth.sessionCookie('djong_session', { userId: 'u1' });
      assert.match(cookie, /HttpOnly/);
      assert.match(cookie, /SameSite=Lax/);
      assert.match(cookie, /Secure/);
    } finally {
      if (previous === undefined) delete process.env.DJONG_ENV;
      else process.env.DJONG_ENV = previous;
    }
  });

  it('blocks cross-origin SSE and WebSocket connections by default', async () => {
    const live = new LiveHub();
    let status = null;
    const fakeRes = {
      writeHead(code) { status = code; },
      end() {},
      write() {},
    };
    await live.handleSSE(
      { headers: { origin: 'https://evil.example', host: 'djongjs.dev' } },
      fakeRes
    );
    assert.equal(status, 403);

    const ws = new DjongWS();
    let response = '';
    const fakeSocket = {
      destroyed: false,
      writableEnded: false,
      write(chunk) { response += chunk; },
      destroy() { this.destroyed = true; },
      on() {},
    };
    ws.register('/chat', () => {});
    await ws.handleUpgrade(
      {
        url: '/chat',
        headers: {
          host: 'djongjs.dev',
          origin: 'https://evil.example',
          'sec-websocket-key': 'test-key',
        },
      },
      fakeSocket
    );
    assert.match(response, /^HTTP\/1\.1 403 Forbidden/);
  });

  it('blocks CRLF injection and protocol-relative open redirects in ctx.redirect and ctx.setCookie', async () => {
    const app = createApp();
    app.get('/redir', (ctx) => ctx.redirect(ctx.query.to));
    app.get('/redir-ext', (ctx) => ctx.redirect(ctx.query.to, 302, { allowExternal: true }));
    app.get('/cookie', (ctx) => {
      ctx.setCookie(ctx.query.val);
      return { ok: true };
    });

    const client = createTestClient(app);

    // CRLF injection rejected with 400
    const crlfRes = await client.get('/redir?to=%2Fok%0d%0aSet-Cookie:%20pwn=1');
    assert.equal(crlfRes.status, 400);

    // Protocol-relative // redirect blocked by default
    const openRes = await client.get('/redir?to=//evil.example/phish');
    assert.equal(openRes.status, 400);

    // javascript: scheme always blocked
    const jsRes = await client.get('/redir-ext?to=javascript:alert(1)');
    assert.equal(jsRes.status, 400);

    // Relative redirect allowed
    const okRes = await client.get('/redir?to=/dashboard');
    assert.equal(okRes.status, 302);
    assert.equal(okRes.headers.get('location'), '/dashboard');

    // Cookie CRLF rejected
    const cookieRes = await client.get('/cookie?val=a=1%0d%0aX-Injected:1');
    assert.equal(cookieRes.status, 400);
  });

  it('strips prototype-pollution keys from query params, cookies, and multipart fields, and sanitizes dot-dot upload filenames', async () => {
    const app = createApp();
    app.get('/q', (ctx) => {
      const cookies = ctx.auth.parseCookies(ctx.req);
      return {
        hasProtoQuery: Object.hasOwn(ctx.query, '__proto__'),
        hasCtorQuery: Object.hasOwn(ctx.query, 'constructor'),
        hasProtoCookie: Object.hasOwn(cookies, '__proto__'),
        ok: ctx.query.ok,
      };
    });
    const client = createTestClient(app);
    const res = await client.get('/q?__proto__=x&constructor=y&ok=1', {
      headers: { cookie: '__proto__=bad; session=good' },
    });
    assert.equal(res.status, 200);
    assert.equal(res.data.hasProtoQuery, false);
    assert.equal(res.data.hasCtorQuery, false);
    assert.equal(res.data.hasProtoCookie, false);
    assert.equal(res.data.ok, '1');

    // Upload filename sanitization for ".." and "." and multipart __proto__ field
    const boundary = 'bnd2';
    const raw =
      `--${boundary}\r\nContent-Disposition: form-data; name="__proto__"\r\n\r\npolluted\r\n` +
      `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename=".."\r\nContent-Type: text/plain\r\n\r\nhi\r\n` +
      `--${boundary}--\r\n`;
    const parsed = parseMultipartBuffer(Buffer.from(raw), boundary);
    assert.equal(Object.hasOwn(parsed.fields, '__proto__'), false);
    assert.equal(parsed.files[0].filename, 'file');
  });

  it('handles Referer validation with allowedOrigins Set in csrfProtection and blocks cloud metadata hostnames in SSRF guard', async () => {
    assert.equal(isSafeExternalUrl('http://metadata.google.internal/computeMetadata/v1/'), false);
    assert.equal(isSafeExternalUrl('http://[::ffff:127.0.0.1]/admin'), false);
    assert.equal(isSafeExternalUrl('http://0.0.0.0/'), false);
    assert.equal(isSafeExternalUrl('http://169.254.169.254/latest/meta-data/'), false);
    assert.equal(isSafeExternalUrl('file:///etc/passwd'), false);
    assert.equal(isSafeExternalUrl('gopher://127.0.0.1:6379/'), false);

    const app = createApp();
    app.use(csrfProtection({ allowedOrigins: ['https://trusted.example'] }));
    app.post('/mutate', () => ({ ok: true }));
    const client = createTestClient(app);

    const okRes = await client.post('/mutate', {}, { headers: { referer: 'https://trusted.example/form' } });
    assert.equal(okRes.status, 200);
    const badRes = await client.post('/mutate', {}, { headers: { referer: 'https://evil.example/form' } });
    assert.equal(badRes.status, 403);
  });

  it('rejects null bytes in static paths, masks 500 error details in production, and blocks javascript: hrefs in Playground', async () => {
    const html = renderPlayground({ homeHref: 'javascript:alert(1)', faviconHref: 'data:text/html,x' });
    assert.doesNotMatch(html, /javascript:alert/i);
    assert.doesNotMatch(html, /data:text\/html/i);

    const app = createApp();
    app.static('/assets', '.');
    app.get('/boom', () => {
      throw new Error('SECRET_DB_PASSWORD_LEAK');
    });

    const prevEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      const client = createTestClient(app);
      const nullRes = await client.get('/assets/package.json%00.txt');
      assert.equal(nullRes.status, 400);

      const errRes = await client.get('/boom');
      assert.equal(errRes.status, 500);
      assert.equal(errRes.data.error, 'Internal Server Error');
    } finally {
      if (prevEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = prevEnv;
    }
  });
});
