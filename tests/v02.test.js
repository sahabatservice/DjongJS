import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import {
  createApp,
  s,
  signal,
  computed,
  effect,
  html,
  raw,
  DjongSQLite,
  DjongAI,
  secureHeaders,
  rateLimit,
} from '../src/index.js';

describe('DjongJS v0.2 features', () => {
  const apps = [];
  const tempDirs = [];

  afterEach(async () => {
    while (apps.length) {
      await apps.pop().close();
    }
    while (tempDirs.length) {
      fs.rmSync(tempDirs.pop(), { recursive: true, force: true });
    }
  });

  it('escapes XSS in html tagged templates and allows raw()', () => {
    const unsafe = '<script>alert(1)</script>';
    const rendered = html`<div>${unsafe} ${raw('<b>ok</b>')}</div>`;
    assert.equal(rendered.value, '<div>&lt;script&gt;alert(1)&lt;/script&gt; <b>ok</b></div>');
  });

  it('loads Next-style file-based routes including dynamic and catch-all segments', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jong-routes-'));
    tempDirs.push(dir);
    fs.mkdirSync(path.join(dir, 'users'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'docs'), { recursive: true });

    fs.writeFileSync(
      path.join(dir, 'index.js'),
      'export function GET(ctx) { ctx.json({ page: "home" }); }'
    );
    fs.writeFileSync(
      path.join(dir, 'users', '[id].js'),
      'export function GET(ctx) { ctx.json({ userId: ctx.params.id }); }'
    );
    fs.writeFileSync(
      path.join(dir, 'docs', '[...slug].js'),
      'export function GET(ctx) { ctx.json({ slug: ctx.params["*"] }); }'
    );

    const app = createApp();
    apps.push(app);
    const loaded = await app.loadRoutes(dir);
    assert.equal(loaded.length, 3);

    const { url } = await app.listen(0);
    assert.deepEqual(await (await fetch(`${url}/`)).json(), { page: 'home' });
    assert.deepEqual(await (await fetch(`${url}/users/42`)).json(), { userId: '42' });
    assert.deepEqual(await (await fetch(`${url}/docs/guide/getting-started`)).json(), {
      slug: 'guide/getting-started',
    });
  });

  it('supports native SQLite queries and idempotent migrations', () => {
    const sqlite = new DjongSQLite(':memory:');
    const firstRun = sqlite.migrate([
      {
        id: '001_create_items',
        sql: 'CREATE TABLE items (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL);',
      },
    ]);
    const secondRun = sqlite.migrate([
      {
        id: '001_create_items',
        sql: 'CREATE TABLE items (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL);',
      },
    ]);

    assert.deepEqual(firstRun, ['001_create_items']);
    assert.deepEqual(secondRun, []);

    sqlite.run('INSERT INTO items (name) VALUES (?)', ['DjongJS']);
    const rows = sqlite.query('SELECT id, name FROM items');
    assert.equal(rows.length, 1);
    assert.equal(rows[0].name, 'DjongJS');
    sqlite.close();
  });

  it('serves static files and blocks path traversal', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jong-static-'));
    tempDirs.push(dir);
    fs.writeFileSync(path.join(dir, 'hello.txt'), 'hi from DjongJS');

    const app = createApp();
    apps.push(app);
    app.static('/assets', dir);

    const { url } = await app.listen(0);
    const okRes = await fetch(`${url}/assets/hello.txt`);
    assert.equal(okRes.status, 200);
    assert.equal(await okRes.text(), 'hi from DjongJS');

    const parsedUrl = new URL(url);
    const badStatus = await new Promise((resolve, reject) => {
      http
        .get(
          {
            hostname: parsedUrl.hostname,
            port: parsedUrl.port,
            path: '/assets/%2e%2e/package.json',
          },
          (res) => {
            res.resume();
            resolve(res.statusCode);
          }
        )
        .on('error', reject);
    });
    assert.equal(badStatus, 403);
  });

  it('applies secureHeaders and rateLimit middlewares', async () => {
    const app = createApp();
    apps.push(app);
    app.use(secureHeaders());
    app.use(rateLimit({ windowMs: 60_000, max: 2 }));
    app.get('/ping', (ctx) => ctx.json({ pong: true }));

    const { url } = await app.listen(0);
    const r1 = await fetch(`${url}/ping`);
    assert.equal(r1.status, 200);
    assert.equal(r1.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(r1.headers.get('x-ratelimit-remaining'), '1');

    const r2 = await fetch(`${url}/ping`);
    assert.equal(r2.status, 200);

    const r3 = await fetch(`${url}/ping`);
    assert.equal(r3.status, 429);
  });

  it('calls AI chat endpoint using native fetch', async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async (_url, init) => {
      const body = JSON.parse(init.body);
      assert.equal(body.messages[0].content, 'Halo DjongJS');
      return new Response(
        JSON.stringify({ choices: [{ message: { content: 'Halo juga!' } }] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    };

    try {
      const ai = new DjongAI({ apiKey: 'test-key', model: 'test-model' });
      const reply = await ai.chat('Halo DjongJS');
      assert.equal(reply, 'Halo juga!');
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
