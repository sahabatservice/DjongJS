import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createApp, s, csrfProtection } from '../src/index.js';

describe('DjongJS security & 20-year Web-Standard runtime', () => {
  const apps = [];

  afterEach(async () => {
    while (apps.length) {
      await apps.pop().close();
    }
  });

  it('enforces maxBodyBytes (413) and strips prototype pollution keys', async () => {
    const app = createApp({ maxBodyBytes: 64 });
    apps.push(app);

    app.post('/echo', (ctx) => {
      assert.equal(Object.prototype.hasOwnProperty.call(ctx.body, '__proto__'), false);
      assert.equal(Object.prototype.hasOwnProperty.call(ctx.body, 'constructor'), false);
      ctx.json({ clean: ctx.body });
    });

    const { url } = await app.listen(0);

    // Prototype pollution payload under 64 bytes
    const res = await fetch(`${url}/echo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"name":"ok","__proto__":{"admin":true},"constructor":{}}',
    });
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.deepEqual(data.clean, { name: 'ok' });

    // Oversized payload > 64 bytes -> 413
    const bigRes = await fetch(`${url}/echo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'a'.repeat(128) }),
    });
    assert.equal(bigRes.status, 413);
  });

  it('blocks cross-site POST requests with csrfProtection()', async () => {
    const app = createApp();
    apps.push(app);

    app.use(csrfProtection());
    app.post('/transfer', (ctx) => ctx.json({ transferred: true }));

    const { url } = await app.listen(0);
    const host = new URL(url).host;

    const evil = await fetch(`${url}/transfer`, {
      method: 'POST',
      headers: { Origin: 'https://evil.example', Host: host },
    });
    assert.equal(evil.status, 403);

    const good = await fetch(`${url}/transfer`, {
      method: 'POST',
      headers: { Origin: url, Host: host },
    });
    assert.equal(good.status, 200);

    const cookieMissingOrigin = await fetch(`${url}/transfer`, {
      method: 'POST',
      headers: { Host: host, Cookie: 'djong_session=test' },
    });
    assert.equal(cookieMissingOrigin.status, 403);
  });

  it('runs via Web-Standard app.fetch(Request) without a TCP server', async () => {
    const app = createApp({ name: 'Edge App' });
    app.get('/ping', (ctx) => ctx.json({ runtime: 'web-standard' }));
    app.action('math.add', s.object({ a: s.number(), b: s.number() }), async (input) => ({
      sum: input.a + input.b,
    }));

    const res1 = await app.fetch(new Request('https://djongjs.dev/ping'));
    assert.equal(res1.status, 200);
    assert.deepEqual(await res1.json(), { runtime: 'web-standard' });

    const res2 = await app.fetch(
      new Request('https://djongjs.dev/__djong/rpc/math.add', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ a: 10, b: 32 }),
      })
    );
    assert.equal(res2.status, 200);
    const body2 = await res2.json();
    assert.equal(body2.ok, true);
    assert.equal(body2.data.sum, 42);
  });

  it('blocks backslash path traversal consistently across Windows, macOS, and Linux', async () => {
    const app = createApp();
    app.static('/pub', process.cwd());

    const res = await app.fetch(new Request('https://djongjs.dev/pub/..%5Cpackage.json'));
    assert.equal(res.status, 403);
  });
});
