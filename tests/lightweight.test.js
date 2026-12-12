import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { createApp } from '../src/index.js';

describe('DjongJS lightweight architecture', () => {
  it('lazy-initializes batteries only when accessed', async () => {
    const app = createApp();
    assert.equal(app._db, null);
    assert.equal(app._live, null);
    assert.equal(app._auth, null);
    assert.equal(app._jobs, null);
    assert.equal(app._ai, null);
    assert.equal(app._i18n, null);
    assert.equal(app._cache, null);
    assert.equal(app._dbs, null);

    app.get('/ping', (ctx) => ctx.json({ ok: true }));
    const res = await app.fetch(new Request('https://djongjs.dev/ping'));
    assert.equal(res.status, 200);

    // Still null for unused batteries after serving a request
    assert.equal(app._db, null);
    assert.equal(app._live, null);
    assert.equal(app._jobs, null);
    assert.equal(app._cache, null);

    // Accessed on demand
    assert.ok(app.cache);
    assert.notEqual(app._cache, null);
    await app.close();
  });

  it('auto-switches to the next free port when the requested port is in use', async () => {
    const first = createApp();
    const second = createApp();
    const a = await first.listen(0);
    const b = await second.listen(a.port); // a.port is busy -> should pick another
    assert.notEqual(b.port, a.port);
    assert.ok(b.port > a.port);
    await first.close();
    await second.close();
  });

  it('serves cached gzipped /__djong/client.js under 4 KB', async () => {
    const app = createApp();
    const res = await app.fetch(
      new Request('https://djongjs.dev/__djong/client.js', {
        headers: { 'Accept-Encoding': 'gzip' },
      })
    );
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-encoding'), 'gzip');

    const gzBuf = Buffer.from(await res.arrayBuffer());
    assert.ok(gzBuf.length < 4096, `Expected gzipped client.js < 4096 bytes, got ${gzBuf.length}`);

    const raw = zlib.gunzipSync(gzBuf).toString('utf8');
    assert.ok(raw.includes('export function signal'));
  });
});
