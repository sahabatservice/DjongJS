import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createApp, rateLimit, parseMultipartBuffer, createTestClient, DjongWS, LiveHub } from '../src/index.js';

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
});
