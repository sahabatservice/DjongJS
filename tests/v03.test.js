import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createApp, s, cors, logger, DjongCache } from '../src/index.js';

describe('DjongJS v0.3 global features', () => {
  const apps = [];

  afterEach(async () => {
    while (apps.length) {
      await apps.pop().close();
    }
  });

  it('supports built-in i18n with Accept-Language, ?lang=, and interpolation', async () => {
    const app = createApp({
      i18n: {
        defaultLocale: 'en',
        messages: {
          en: { greet: { hello: 'Hello, {{name}}!' } },
          id: { greet: { hello: 'Halo, {{name}}!' } },
          ja: { greet: { hello: 'こんにちは, {{name}}!' } },
        },
      },
    });
    apps.push(app);

    app.get('/greet', (ctx) => {
      ctx.json({ locale: ctx.locale, text: ctx.t('greet.hello', { name: 'Budi' }) });
    });

    const { url } = await app.listen(0);

    const enRes = await (await fetch(`${url}/greet`)).json();
    assert.deepEqual(enRes, { locale: 'en', text: 'Hello, Budi!' });

    const idRes = await (
      await fetch(`${url}/greet`, { headers: { 'Accept-Language': 'id-ID,id;q=0.9' } })
    ).json();
    assert.deepEqual(idRes, { locale: 'id', text: 'Halo, Budi!' });

    const jaRes = await (await fetch(`${url}/greet?lang=ja`)).json();
    assert.deepEqual(jaRes, { locale: 'ja', text: 'こんにちは, Budi!' });
  });

  it('supports built-in TTL cache with getOrSet', async () => {
    const cache = new DjongCache();
    let calls = 0;

    const v1 = await cache.getOrSet('stats', 50, async () => {
      calls += 1;
      return { count: 42 };
    });
    const v2 = await cache.getOrSet('stats', 50, async () => {
      calls += 1;
      return { count: 99 };
    });

    assert.deepEqual(v1, { count: 42 });
    assert.deepEqual(v2, { count: 42 });
    assert.equal(calls, 1);

    await new Promise((r) => setTimeout(r, 70));
    assert.equal(cache.get('stats'), undefined);
  });

  it('supports CORS preflight and structured logger middleware', async () => {
    const logs = [];
    const app = createApp();
    apps.push(app);

    app.use(logger((msg) => logs.push(msg)));
    app.use(cors({ origin: 'https://djongjs.dev' }));
    app.get('/data', (ctx) => ctx.json({ ok: true }));

    const { url } = await app.listen(0);

    const preflight = await fetch(`${url}/data`, { method: 'OPTIONS' });
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers.get('access-control-allow-origin'), 'https://djongjs.dev');

    const res = await fetch(`${url}/data`);
    assert.equal(res.status, 200);
    assert.ok(logs.some((l) => l.includes('GET /data -> 200')));
  });

  it('serves auto-generated /__djong/docs explorer and generates TypeScript definitions', async () => {
    const app = createApp({ name: 'Global App' });
    apps.push(app);

    app.get('/status', (ctx) => ctx.json({ up: true }));
    app.action(
      'users.create',
      s.object({
        name: s.string().min(2),
        role: s.enum(['user', 'admin']).optional(),
      }),
      async (input) => input
    );

    const dts = app.generateTypes();
    assert.ok(dts.includes('export interface DjongActions'));
    assert.ok(dts.includes('"users.create": { "name": string; "role"?: "user" | "admin" }'));

    const { url } = await app.listen(0);
    const docsRes = await fetch(`${url}/__djong/docs`);
    assert.equal(docsRes.status, 200);
    const docsHtml = await docsRes.text();
    assert.ok(docsHtml.includes('Global App — API &amp; RPC Explorer'));
    assert.ok(docsHtml.includes('users.create'));
    assert.ok(docsHtml.includes('/status'));
  });
});
