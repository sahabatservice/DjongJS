import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { createApp, compress, createTestClient, renderPlayground } from '../src/index.js';

describe('DjongJS Studio & Gzip Response Compression', () => {
  it('serves /__djong/studio dashboard and respects studio: false', async () => {
    const app = createApp({ name: 'Studio App' });
    app.get('/hello', (ctx) => ctx.json({ ok: true }));

    const client = createTestClient(app);
    const res = await client.get('/__djong/studio');
    assert.equal(res.status, 200);
    assert.ok(res.data.includes('DjongJS Studio'));
    assert.ok(res.data.includes('/hello'));

    const prodApp = createApp({ studio: false });
    const prodClient = createTestClient(prodApp);
    const hidden = await prodClient.get('/__djong/studio');
    assert.equal(hidden.status, 404);
  });

  it('compresses large JSON responses with gzip via compress() middleware', async () => {
    const app = createApp();
    app.use(compress({ threshold: 100 }));
    app.get('/big', (ctx) => ctx.json({ payload: 'x'.repeat(500) }));

    const res = await app.fetch(
      new Request('https://djong.test/big', {
        headers: { 'Accept-Encoding': 'gzip' },
      })
    );
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-encoding'), 'gzip');

    const raw = zlib.gunzipSync(Buffer.from(await res.arrayBuffer())).toString('utf8');
    const parsed = JSON.parse(raw);
    assert.equal(parsed.payload.length, 500);
  });

  it('renders self-contained Live In-Browser Playground HTML', () => {
    const htmlOut = renderPlayground();
    assert.ok(htmlOut.includes('DjongJS Live Playground'));
    assert.ok(htmlOut.includes('sandbox="allow-scripts"'));
    assert.ok(htmlOut.includes('export function signal'));
  });
});
