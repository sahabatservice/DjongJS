import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  createApp,
  s,
  DjongCrypto,
  createTestClient,
  createTelemetry,
  paginate,
  slugify,
  retry,
  pick,
  omit,
} from '../src/index.js';

describe('DjongJS advanced standard libraries', () => {
  it('encrypts and decrypts payloads with AES-256-GCM and rejects wrong keys', () => {
    const encrypted = DjongCrypto.encrypt('top-secret-data', 'master-key-1');
    assert.notEqual(encrypted, 'top-secret-data');
    assert.equal(DjongCrypto.decrypt(encrypted, 'master-key-1'), 'top-secret-data');
    assert.throws(() => DjongCrypto.decrypt(encrypted, 'wrong-key'));
  });

  it('generates and verifies RFC 6238 TOTP 2FA codes', () => {
    const secret = DjongCrypto.generateTotpSecret();
    const now = Date.now();
    const code = DjongCrypto.generateTotp(secret, now);
    assert.equal(code.length, 6);
    assert.equal(DjongCrypto.verifyTotp(secret, code, 1, now), true);
    assert.equal(DjongCrypto.verifyTotp(secret, '000000', 0, now + 600_000), false);
  });

  it('provides Supertest-style createTestClient() and Prometheus telemetry', async () => {
    const app = createApp({ name: 'obs-app' });
    const telemetry = createTelemetry('obs_app');

    app.use(telemetry.middleware());
    app.get('/items', (ctx) => ctx.json({ items: [1, 2, 3], reqId: ctx.requestId }));
    app.action('math.double', s.object({ n: s.number() }), async (input) => ({ out: input.n * 2 }));
    app.get('/metrics', (ctx) => ctx.html(telemetry.toPrometheus()));

    const client = createTestClient(app);

    const r1 = await client.get('/items');
    assert.equal(r1.status, 200);
    assert.ok(r1.headers.get('x-request-id'));
    assert.deepEqual(r1.data.items, [1, 2, 3]);

    const r2 = await client.rpc('math.double', { n: 21 });
    assert.equal(r2.status, 200);
    assert.equal(r2.data.data.out, 42);

    const prom = await client.get('/metrics');
    assert.ok(prom.data.includes('djong_requests_total{app="obs_app"} 2'));
  });

  it('provides paginate, slugify, retry, pick, and omit utilities', async () => {
    const page2 = paginate([1, 2, 3, 4, 5], { page: 2, limit: 2 });
    assert.deepEqual(page2.data, [3, 4]);
    assert.equal(page2.meta.totalPages, 3);
    assert.equal(page2.meta.hasNext, true);
    assert.equal(page2.meta.hasPrev, true);

    assert.equal(slugify('Halo DjongJS v0.3!'), 'halo-djongjs-v0-3');
    assert.deepEqual(pick({ a: 1, b: 2, c: 3 }, ['a', 'c']), { a: 1, c: 3 });
    assert.deepEqual(omit({ a: 1, b: 2, c: 3 }, ['b']), { a: 1, c: 3 });

    let tries = 0;
    const val = await retry(
      async () => {
        tries += 1;
        if (tries < 2) throw new Error('flaky');
        return 'ok';
      },
      { retries: 2, delayMs: 5 }
    );
    assert.equal(val, 'ok');
    assert.equal(tries, 2);
  });
});
