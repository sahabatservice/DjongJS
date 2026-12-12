import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createApp, s, createTestClient } from '../src/index.js';

describe('DjongJS DX polish (group, patch, validate, onError)', () => {
  it('supports route groups and PATCH method', async () => {
    const app = createApp();
    app.group('/api/v1', (api) => {
      api.get('/health', (ctx) => ctx.json({ ok: true }));
      api.patch('/items/:id', (ctx) => ctx.json({ id: ctx.params.id, patch: ctx.body }));
    });

    const client = createTestClient(app);
    const r1 = await client.get('/api/v1/health');
    assert.equal(r1.status, 200);
    assert.deepEqual(r1.data, { ok: true });

    const r2 = await client.request('PATCH', '/api/v1/items/99', { body: { name: 'Updated' } });
    assert.equal(r2.status, 200);
    assert.deepEqual(r2.data, { id: '99', patch: { name: 'Updated' } });
  });

  it('validates HTTP request bodies via ctx.validate() and runs custom onError()', async () => {
    const app = createApp();
    let capturedErr = null;

    app.onError((err, ctx) => {
      capturedErr = err.message;
      if (!err.statusCode) {
        ctx.json({ ok: false, custom: true }, 500);
      }
    });

    const bodySchema = s.object({ title: s.string().min(3) });
    app.post('/posts', (ctx) => {
      const valid = ctx.validate(bodySchema);
      ctx.json({ created: valid }, 201);
    });

    app.get('/boom', () => {
      throw new Error('unexpected crash');
    });

    const client = createTestClient(app);

    const bad = await client.post('/posts', { title: 'ab' });
    assert.equal(bad.status, 400);
    assert.equal(bad.data.ok, false);
    assert.ok(Array.isArray(bad.data.errors));

    const ok = await client.post('/posts', { title: 'Hello DjongJS' });
    assert.equal(ok.status, 201);
    assert.deepEqual(ok.data, { created: { title: 'Hello DjongJS' } });

    const boom = await client.get('/boom');
    assert.equal(boom.status, 500);
    assert.equal(boom.data.custom, true);
    assert.equal(capturedErr, 'unexpected crash');
  });
});
