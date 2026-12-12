import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createApp, s, signal, computed, effect } from '../src/index.js';

describe('DjongJS core & batteries', () => {
  const apps = [];

  afterEach(async () => {
    while (apps.length) {
      const a = apps.pop();
      await a.close();
    }
  });

  it('validates schemas with built-in s.* validator', () => {
    const userSchema = s.object({
      name: s.string().min(2),
      email: s.string().email(),
      role: s.enum(['admin', 'member']).default('member'),
    });

    const valid = userSchema.parse({ name: 'Budi', email: 'budi@djong.dev' });
    assert.equal(valid.ok, true);
    assert.deepEqual(valid.value, {
      name: 'Budi',
      email: 'budi@djong.dev',
      role: 'member',
    });

    const invalid = userSchema.parse({ name: 'A', email: 'not-an-email' });
    assert.equal(invalid.ok, false);
    assert.ok(invalid.errors.length >= 1);
  });

  it('supports signals, computed, and effects without Virtual DOM', () => {
    const count = signal(2);
    const doubled = computed(() => count.value * 2);
    const observed = [];

    effect(() => {
      observed.push(doubled.value);
    });

    count.value = 5;
    count.value = 5; // same value should not re-trigger
    count.value = 10;

    assert.deepEqual(observed, [4, 10, 20]);
  });

  it('handles Zero-API RPC actions, dynamic routes, DB, and health endpoint', async () => {
    const app = createApp({ name: 'test-app' });
    apps.push(app);

    const notes = app.db.collection('notes');
    let changeCount = 0;
    app.db.onChange('notes', () => {
      changeCount += 1;
    });

    app.get('/hello/:name', (ctx) => {
      ctx.json({ hello: ctx.params.name });
    });

    app.action(
      'notes.add',
      s.object({ text: s.string().nonempty() }),
      async (input, ctx) => ctx.db.collection('notes').insert({ text: input.text })
    );

    const { url } = await app.listen(0);

    // Dynamic route
    const routeRes = await fetch(`${url}/hello/djong`);
    assert.equal(routeRes.status, 200);
    assert.deepEqual(await routeRes.json(), { hello: 'djong' });

    // Valid RPC call
    const rpcOk = await fetch(`${url}/__djong/rpc/notes.add`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'Belajar DjongJS' }),
    });
    assert.equal(rpcOk.status, 200);
    const rpcOkBody = await rpcOk.json();
    assert.equal(rpcOkBody.ok, true);
    assert.equal(rpcOkBody.data.text, 'Belajar DjongJS');
    assert.equal(changeCount, 1);
    assert.equal(notes.count(), 1);

    // Invalid RPC input -> 400
    const rpcBad = await fetch(`${url}/__djong/rpc/notes.add`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: '' }),
    });
    assert.equal(rpcBad.status, 400);
    const rpcBadBody = await rpcBad.json();
    assert.equal(rpcBadBody.ok, false);

    // Health introspection
    const healthRes = await fetch(`${url}/__djong/health`);
    const health = await healthRes.json();
    assert.equal(health.ok, true);
    assert.deepEqual(health.actions, ['notes.add']);

    // Built-in client runtime served
    const clientRes = await fetch(`${url}/__djong/client.js`);
    assert.equal(clientRes.status, 200);
    const clientText = await clientRes.text();
    assert.ok(clientText.includes('export function signal'));
  });

  it('hashes passwords and signs/verifies session tokens safely', () => {
    const app = createApp({ secret: 'super-secret-key' });
    const hash = app.auth.hashPassword('rahasia123');
    assert.equal(app.auth.verifyPassword('rahasia123', hash), true);
    assert.equal(app.auth.verifyPassword('salah', hash), false);

    const token = app.auth.signToken({ userId: 'u1', role: 'admin' }, 60);
    const verified = app.auth.verifyToken(token);
    assert.equal(verified.userId, 'u1');
    assert.equal(verified.role, 'admin');

    // Tampered token must fail
    const tampered = `${token}x`;
    assert.equal(app.auth.verifyToken(tampered), null);
  });

  it('executes background queue jobs with retry', async () => {
    const app = createApp();
    let attempts = 0;

    app.queue.define('flaky-task', async (payload) => {
      attempts += 1;
      if (attempts < 2) throw new Error('temporary failure');
      return { processed: payload.id, attempts };
    });

    const result = await app.queue.enqueue('flaky-task', { id: 42 }, { retries: 2 });
    assert.deepEqual(result, { processed: 42, attempts: 2 });
  });
});
