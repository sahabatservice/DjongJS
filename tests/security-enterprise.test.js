import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  createApp,
  secureHeaders,
  logger,
  isSafeExternalUrl,
  redactSecrets,
  DjongAuth,
  createLoginGuard,
  DjongWebhooks,
  DjongAI,
} from '../src/index.js';

describe('DjongJS enterprise zero-dependency security features', () => {
  const apps = [];

  afterEach(async () => {
    while (apps.length) {
      await apps.pop().close();
    }
  });

  it('blocks SSRF targets in isSafeExternalUrl() while allowing public http/https URLs', () => {
    // Public external URLs should pass
    assert.equal(isSafeExternalUrl('https://api.example.com/webhooks'), true);
    assert.equal(isSafeExternalUrl('http://93.184.216.34/hook'), true);
    assert.equal(isSafeExternalUrl('https://[2606:2800:220:1:248:1893:25c8:1946]/'), true);

    // Non-http(s) schemes and malformed inputs must be rejected
    assert.equal(isSafeExternalUrl('file:///etc/passwd'), false);
    assert.equal(isSafeExternalUrl('ftp://example.com/file'), false);
    assert.equal(isSafeExternalUrl('javascript:alert(1)'), false);
    assert.equal(isSafeExternalUrl('not-a-url'), false);
    assert.equal(isSafeExternalUrl(''), false);

    // Localhost and .local hostnames must be rejected
    assert.equal(isSafeExternalUrl('http://localhost:3000/admin'), false);
    assert.equal(isSafeExternalUrl('http://sub.localhost/test'), false);
    assert.equal(isSafeExternalUrl('http://printer.local/api'), false);

    // Private IPv4 and cloud metadata endpoints must be rejected
    assert.equal(isSafeExternalUrl('http://0.0.0.0/'), false);
    assert.equal(isSafeExternalUrl('http://127.0.0.1:8080/'), false);
    assert.equal(isSafeExternalUrl('http://127.255.255.254/'), false);
    assert.equal(isSafeExternalUrl('http://10.0.0.1/internal'), false);
    assert.equal(isSafeExternalUrl('http://172.16.0.5/internal'), false);
    assert.equal(isSafeExternalUrl('http://172.31.255.254/internal'), false);
    assert.equal(isSafeExternalUrl('http://192.168.1.1/router'), false);
    assert.equal(isSafeExternalUrl('http://169.254.169.254/latest/meta-data/'), false);

    // Public IPv4 adjacent to 172.16.0.0/12 must be allowed
    assert.equal(isSafeExternalUrl('http://172.15.0.1/ok'), true);
    assert.equal(isSafeExternalUrl('http://172.32.0.1/ok'), true);

    // Private IPv6 and IPv4-mapped IPv6 addresses must be rejected
    assert.equal(isSafeExternalUrl('http://[::1]/'), false);
    assert.equal(isSafeExternalUrl('http://[::]/'), false);
    assert.equal(isSafeExternalUrl('http://[fc00::1]/'), false);
    assert.equal(isSafeExternalUrl('http://[fd12:3456::1]/'), false);
    assert.equal(isSafeExternalUrl('http://[fe80::1]/'), false);
    assert.equal(isSafeExternalUrl('http://[::ffff:127.0.0.1]/'), false);
    assert.equal(isSafeExternalUrl('http://[::ffff:169.254.169.254]/'), false);
    assert.equal(isSafeExternalUrl('http://[::ffff:10.0.0.1]/'), false);

    // Explicit opt-in allows private URLs while still rejecting non-http(s) schemes
    assert.equal(isSafeExternalUrl('http://localhost:11434/v1/chat/completions', { allowPrivateUrls: true }), true);
    assert.equal(isSafeExternalUrl('file:///etc/passwd', { allowPrivateUrls: true }), false);
  });

  it('enforces SSRF protection in DjongAI unless allowPrivateUrls is true', async () => {
    const originalFetch = globalThis.fetch;
    let fetchCalls = 0;
    globalThis.fetch = async () => {
      fetchCalls += 1;
      return new Response(
        JSON.stringify({ choices: [{ message: { content: 'local-ok' } }] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    };

    try {
      const blockedAi = new DjongAI({ endpoint: 'http://169.254.169.254/latest/meta-data/' });
      await assert.rejects(() => blockedAi.chat('hello'), /SSRF blocked/);
      assert.equal(fetchCalls, 0);

      const localAi = new DjongAI({
        endpoint: 'http://127.0.0.1:11434/v1/chat/completions',
        allowPrivateUrls: true,
      });
      const reply = await localAi.chat('hello');
      assert.equal(reply, 'local-ok');
      assert.equal(fetchCalls, 1);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('sets CSP with per-request cryptographic nonce and HSTS in secureHeaders()', async () => {
    const app = createApp({ autoSecurity: false });
    apps.push(app);
    app.use(secureHeaders({ csp: true, hsts: true }));
    app.get('/page', (ctx) => ctx.json({ nonce: ctx.cspNonce }));

    const { url } = await app.listen(0);
    const r1 = await fetch(`${url}/page`);
    const b1 = await r1.json();
    const csp1 = r1.headers.get('content-security-policy');
    const hsts1 = r1.headers.get('strict-transport-security');

    assert.equal(r1.status, 200);
    assert.ok(b1.nonce && b1.nonce.length >= 16);
    assert.ok(csp1.includes(`'nonce-${b1.nonce}'`));
    assert.ok(csp1.includes("default-src 'self'"));
    assert.equal(hsts1, 'max-age=31536000; includeSubDomains');
    assert.equal(r1.headers.get('x-content-type-options'), 'nosniff');

    // Second request must receive a fresh, distinct nonce
    const r2 = await fetch(`${url}/page`);
    const b2 = await r2.json();
    assert.notEqual(b1.nonce, b2.nonce);

    // Custom CSP string and custom HSTS string
    const app2 = createApp({ autoSecurity: false });
    apps.push(app2);
    app2.use(
      secureHeaders({
        csp: "default-src 'none'; script-src 'self'",
        hsts: 'max-age=63072000; includeSubDomains; preload',
        'X-Custom-Sec': 'enabled',
      })
    );
    app2.get('/custom', (ctx) => ctx.json({ ok: true }));

    const { url: url2 } = await app2.listen(0);
    const rc = await fetch(`${url2}/custom`);
    assert.equal(rc.headers.get('content-security-policy'), "default-src 'none'; script-src 'self'");
    assert.equal(rc.headers.get('strict-transport-security'), 'max-age=63072000; includeSubDomains; preload');
    assert.equal(rc.headers.get('x-custom-sec'), 'enabled');
    assert.equal(rc.headers.get('csp'), null);
    assert.equal(rc.headers.get('hsts'), null);
  });

  it('supports jti token revocation and brute-force login lockout in DjongAuth', () => {
    let fakeNow = 1_000_000;
    const auth = new DjongAuth('enterprise-test-secret', {
      maxAttempts: 3,
      lockoutMs: 60_000,
      now: () => fakeNow,
    });

    // Token revocation via full token and via jti
    const token1 = auth.signToken({ userId: 1 });
    const token2 = auth.signToken({ userId: 2 });
    const decoded1 = auth.verifyToken(token1);
    const decoded2 = auth.verifyToken(token2);

    assert.ok(decoded1?.jti);
    assert.ok(decoded2?.jti);
    assert.notEqual(decoded1.jti, decoded2.jti);
    assert.equal(auth.isRevoked(decoded1.jti), false);

    assert.equal(auth.revokeToken(token1), true);
    assert.equal(auth.isRevoked(decoded1.jti), true);
    assert.equal(auth.verifyToken(token1), null);
    assert.equal(auth.verifyToken(token2)?.userId, 2);

    // Revoke by raw jti
    assert.equal(auth.revokeToken(decoded2.jti), true);
    assert.equal(auth.isRevoked(decoded2.jti), true);
    assert.equal(auth.verifyToken(token2), null);

    // Brute-force lockout lifecycle
    assert.equal(auth.isLockedOut('alice@example.com'), false);
    const a1 = auth.recordFailedLogin('alice@example.com');
    assert.equal(a1.attempts, 1);
    assert.equal(a1.locked, false);
    assert.equal(a1.remainingAttempts, 2);

    auth.recordFailedLogin('alice@example.com');
    const a3 = auth.recordFailedLogin('alice@example.com');
    assert.equal(a3.attempts, 3);
    assert.equal(a3.locked, true);
    assert.equal(a3.remainingAttempts, 0);
    assert.equal(auth.isLockedOut('alice@example.com'), true);

    // Advance past lockout window
    fakeNow += 61_000;
    assert.equal(auth.isLockedOut('alice@example.com'), false);

    // Reset clears attempts and lockout immediately
    const guard = createLoginGuard({ maxAttempts: 2, lockoutMs: 30_000, now: () => fakeNow });
    guard.recordFailedLogin('bob');
    guard.recordFailedLogin('bob');
    assert.equal(guard.isLockedOut('bob'), true);
    guard.resetLoginAttempts('bob');
    assert.equal(guard.isLockedOut('bob'), false);
  });

  it('recursively redacts sensitive keys in redactSecrets() and logger()', async () => {
    const input = {
      user: 'alice',
      password: 'super-secret-password',
      nested: {
        api_key: 'sk-12345',
        apiKey: 'sk-67890',
        refresh_token: 'rt-abc',
        access_token: 'at-xyz',
        safe: 'visible',
      },
      headers: {
        Authorization: 'Bearer top-secret',
        Cookie: 'session=abc',
        'Set-Cookie': 'session=def',
        'X-Api-Key': 'key-999',
        'User-Agent': 'DjongTest/1.0',
      },
      list: [{ pass: '123', secret: 'xyz', token: 'tok', label: 'ok' }],
    };

    const redacted = redactSecrets(input);
    // Original object must not be mutated
    assert.equal(input.password, 'super-secret-password');
    assert.equal(redacted.user, 'alice');
    assert.equal(redacted.password, '[REDACTED]');
    assert.equal(redacted.nested.api_key, '[REDACTED]');
    assert.equal(redacted.nested.apiKey, '[REDACTED]');
    assert.equal(redacted.nested.refresh_token, '[REDACTED]');
    assert.equal(redacted.nested.access_token, '[REDACTED]');
    assert.equal(redacted.nested.safe, 'visible');
    assert.equal(redacted.headers.Authorization, '[REDACTED]');
    assert.equal(redacted.headers.Cookie, '[REDACTED]');
    assert.equal(redacted.headers['Set-Cookie'], '[REDACTED]');
    assert.equal(redacted.headers['X-Api-Key'], '[REDACTED]');
    assert.equal(redacted.headers['User-Agent'], 'DjongTest/1.0');
    assert.equal(redacted.list[0].pass, '[REDACTED]');
    assert.equal(redacted.list[0].secret, '[REDACTED]');
    assert.equal(redacted.list[0].token, '[REDACTED]');
    assert.equal(redacted.list[0].label, 'ok');

    // Logger middleware redacts headers and metadata
    const entries = [];
    const app = createApp({ autoSecurity: false });
    apps.push(app);
    app.use(
      logger((line, meta) => entries.push({ line, meta }), {
        includeHeaders: true,
        meta: { secret: 'should-hide', service: 'billing' },
      })
    );
    app.get('/secret-check', (ctx) => ctx.json({ ok: true }));

    const { url } = await app.listen(0);
    await fetch(`${url}/secret-check`, {
      headers: {
        Authorization: 'Bearer live-secret-token',
        Cookie: 'sid=supersecret',
        'X-Api-Key': 'my-api-key',
      },
    });

    assert.equal(entries.length, 1);
    assert.ok(!entries[0].line.includes('live-secret-token'));
    assert.ok(!entries[0].line.includes('supersecret'));
    assert.ok(!entries[0].line.includes('my-api-key'));
    assert.ok(!entries[0].line.includes('should-hide'));
    assert.equal(entries[0].meta.headers.authorization, '[REDACTED]');
    assert.equal(entries[0].meta.headers.cookie, '[REDACTED]');
    assert.equal(entries[0].meta.headers['x-api-key'], '[REDACTED]');
    assert.equal(entries[0].meta.secret, '[REDACTED]');
    assert.equal(entries[0].meta.service, 'billing');
  });

  it('enforces replay window and SSRF guard in DjongWebhooks', async () => {
    const secret = 'whsec_enterprise_123';
    const payload = { event: 'invoice.paid', amount: 5000 };
    const now = 1_700_000_000;

    // Valid fresh signature
    const freshSig = DjongWebhooks.sign(payload, secret, now - 10);
    assert.equal(DjongWebhooks.verify(payload, freshSig, secret, { maxAgeSeconds: 300, nowSeconds: now }), true);

    // Stale signature outside replay window must be rejected
    const staleSig = DjongWebhooks.sign(payload, secret, now - 600);
    assert.equal(DjongWebhooks.verify(payload, staleSig, secret, { maxAgeSeconds: 300, nowSeconds: now }), false);

    // send() blocks unsafe private/metadata URLs before invoking fetch
    let fetchInvoked = false;
    const mockFetch = async (url, init) => {
      fetchInvoked = true;
      return new Response(JSON.stringify({ url, sig: init.headers['X-Djong-Signature'], body: init.body }), {
        status: 200,
      });
    };

    await assert.rejects(
      () => DjongWebhooks.send('http://169.254.169.254/latest/meta-data/', payload, secret, { fetch: mockFetch }),
      /SSRF blocked/
    );
    await assert.rejects(
      () => DjongWebhooks.send('http://127.0.0.1:8080/hook', payload, secret, { fetch: mockFetch }),
      /SSRF blocked/
    );
    assert.equal(fetchInvoked, false);

    // send() succeeds for safe external URL and attaches verifiable HMAC signature
    const res = await DjongWebhooks.send('https://hooks.example.com/events', payload, secret, {
      timestamp: now,
      fetch: mockFetch,
    });
    assert.equal(fetchInvoked, true);
    const sent = await res.json();
    assert.equal(
      DjongWebhooks.verify(sent.body, sent.sig, secret, { maxAgeSeconds: 300, nowSeconds: now }),
      true
    );

    // send() allows private URL only when allowPrivateUrls: true
    const privateRes = await DjongWebhooks.send('http://127.0.0.1:9000/hook', payload, secret, {
      allowPrivateUrls: true,
      timestamp: now,
      fetch: mockFetch,
    });
    assert.equal(privateRes.status, 200);
  });
});
