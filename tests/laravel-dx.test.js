import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createApp, createTestClient } from '../src/index.js';

describe('DjongJS Laravel-style route/group middlewares', () => {
  it('runs per-route middlewares in order and blocks when next() is not called', async () => {
    const app = createApp();
    const guard = async (ctx, next) => {
      if (ctx.req.headers['x-role'] !== 'admin') {
        ctx.json({ ok: false, error: 'Admins only' }, 403);
        return;
      }
      await next();
    };
    const tag = async (ctx, next) => {
      ctx.res.setHeader('X-Tagged', 'yes');
      await next();
    };

    app.get('/admin', guard, tag, (ctx) => ctx.json({ welcome: 'admin' }));

    const client = createTestClient(app);
    const denied = await client.get('/admin');
    assert.equal(denied.status, 403);

    const allowed = await client.get('/admin', { headers: { 'x-role': 'admin' } });
    assert.equal(allowed.status, 200);
    assert.equal(allowed.headers.get('x-tagged'), 'yes');
    assert.deepEqual(allowed.data, { welcome: 'admin' });
  });

  it('applies group-level middlewares via { middleware } and api.use()', async () => {
    const app = createApp();
    const trace = async (ctx, next) => {
      ctx.res.setHeader('X-Group', 'v1');
      await next();
    };

    app.group('/api/v1', { middleware: [trace] }, (api) => {
      api.use(async (ctx, next) => {
        ctx.res.setHeader('X-Scoped', 'true');
        await next();
      });
      api.get('/status', (ctx) => ctx.json({ ok: true }));
    });

    const res = await createTestClient(app).get('/api/v1/status');
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('x-group'), 'v1');
    assert.equal(res.headers.get('x-scoped'), 'true');
  });
});
