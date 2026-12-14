import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/index.js';

describe('DjongJS benchmark stability', () => {
  it('serves 5000 in-process requests without accumulating route state', async () => {
    const app = createApp({ name: 'stability-benchmark' });
    app.get('/ping', (ctx) => ctx.json({ ok: true }));

    if (global.gc) global.gc();

    for (let i = 0; i < 500; i += 1) {
      const response = await app.fetch(new Request('https://djong.test/ping'));
      assert.equal(response.status, 200);
      await response.arrayBuffer();
    }

    if (global.gc) global.gc();
    const afterWarmup = process.memoryUsage().heapUsed;

    for (let i = 0; i < 5000; i += 1) {
      const response = await app.fetch(new Request('https://djong.test/ping'));
      assert.equal(response.status, 200);
      await response.arrayBuffer();
    }

    if (global.gc) global.gc();
    const growth = process.memoryUsage().heapUsed - afterWarmup;
    assert.ok(growth < 16 * 1024 * 1024, `Heap grew by ${growth} bytes`);
    await app.close();
  });
});
