import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createApp, CircuitBreaker, createRbac, apiKeyAuth, createTestClient } from '../src/index.js';

describe('DjongJS CircuitBreaker, RBAC & API Key Auth', () => {
  it('opens circuit on repeated failures, uses fallback, and recovers on HALF_OPEN', async () => {
    let healthy = false;
    const breaker = new CircuitBreaker(
      async () => {
        if (!healthy) throw new Error('downstream error');
        return 'live-data';
      },
      { failureThreshold: 2, resetTimeoutMs: 40, fallback: () => 'cached-fallback' }
    );

    assert.equal(await breaker.exec(), 'cached-fallback');
    assert.equal(breaker.state, 'CLOSED');

    assert.equal(await breaker.exec(), 'cached-fallback');
    assert.equal(breaker.state, 'OPEN');

    // Immediately while OPEN -> returns fallback without calling fn
    assert.equal(await breaker.exec(), 'cached-fallback');

    await new Promise((r) => setTimeout(r, 55));
    healthy = true;
    assert.equal(await breaker.exec(), 'live-data');
    assert.equal(breaker.state, 'CLOSED');
  });

  it('enforces RBAC permissions and timing-safe API key authentication', async () => {
    const rbac = createRbac({
      admin: ['*'],
      editor: ['posts.*'],
      viewer: ['posts.read'],
    });

    assert.equal(rbac.can('admin', 'billing.delete'), true);
    assert.equal(rbac.can('editor', 'posts.write'), true);
    assert.equal(rbac.can('viewer', 'posts.write'), false);

    const app = createApp();
    app.use(apiKeyAuth({ keys: ['key_prod_123'] }));
    app.get('/secret', (ctx) => ctx.json({ secret: true }));

    const client = createTestClient(app);
    assert.equal((await client.get('/secret')).status, 401);
    assert.equal((await client.get('/secret', { headers: { 'x-api-key': 'wrong' } })).status, 401);
    assert.equal((await client.get('/secret', { headers: { 'x-api-key': 'key_prod_123' } })).status, 200);
  });
});
