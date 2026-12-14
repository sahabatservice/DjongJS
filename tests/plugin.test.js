import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createApp, s, definePlugin, satisfiesDjongVersion } from '../src/index.js';

describe('DjongJS plugin & extension system', () => {
  const apps = [];

  afterEach(async () => {
    while (apps.length) {
      await apps.pop().close();
    }
  });

  it('validates plugin contracts and rolls back partial setup', async () => {
    const app = createApp();
    apps.push(app);

    assert.equal(satisfiesDjongVersion('0.3.0', '^0.3.0'), true);
    assert.equal(satisfiesDjongVersion('0.4.0', '^0.3.0'), false);
    assert.equal(satisfiesDjongVersion('0.3.0', '>=0.2.0 <0.4.0'), true);

    const compatible = definePlugin({
      name: 'contract-plugin',
      compatibility: '^0.3.0',
      setup(instance) {
        instance.get('/contract/status', (ctx) => ctx.json({ ok: true }));
        return () => {};
      },
    });

    await app.plugin(compatible);
    assert.deepEqual(app.listPlugins()[0], {
      name: 'contract-plugin',
      enabled: true,
      builtIn: false,
      contractVersion: 1,
      compatibility: '^0.3.0',
    });

    const incompatible = definePlugin({
      name: 'incompatible-plugin',
      compatibility: '>=1.0.0',
      setup() {},
    });
    await assert.rejects(
      () => app.plugin(incompatible),
      /requires DjongJS >=1\.0\.0/
    );

    let teardownCalled = false;
    await assert.rejects(
      () => app.plugin({
        name: 'broken-plugin',
        setup(instance) {
          instance.get('/broken-plugin', (ctx) => ctx.json({ ok: true }));
          throw new Error('setup failed');
        },
        teardown() {
          teardownCalled = true;
        },
      }),
      /setup failed/
    );
    assert.equal(teardownCalled, true);
    assert.equal(app.listPlugins().some((plugin) => plugin.name === 'broken-plugin'), false);
    assert.equal((await app.fetch(new Request('https://djongjs.dev/broken-plugin'))).status, 404);
  });

  it('registers, toggles (disable/enable), and unplugs plugins with teardown', async () => {
    const app = createApp();
    apps.push(app);

    let setupCalls = 0;
    let tornDown = false;
    const pingPlugin = {
      name: 'ping-plugin',
      setup(instance, opts) {
        setupCalls += 1;
        instance.get('/plugin-ping', (ctx) => ctx.json({ tag: opts.tag }));
        instance.action('plugin.echo', s.object({ msg: s.string() }), async (input) => ({
          echo: `${opts.tag}:${input.msg}`,
        }));
        return () => {
          tornDown = true;
        };
      },
    };

    await app.plugin(pingPlugin, { tag: 'v1' });
    await app.plugin(pingPlugin, { tag: 'v2' }); // duplicate name skipped

    assert.equal(setupCalls, 1);
    assert.deepEqual(app.inspect().plugins, ['ping-plugin']);

    // Enabled -> 200
    const res1 = await app.fetch(new Request('https://djongjs.dev/plugin-ping'));
    assert.equal(res1.status, 200);
    assert.deepEqual(await res1.json(), { tag: 'v1' });

    const rpc1 = await app.fetch(
      new Request('https://djongjs.dev/__djong/rpc/plugin.echo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ msg: 'halo' }),
      })
    );
    assert.equal((await rpc1.json()).data.echo, 'v1:halo');

    // Disabled -> 503
    assert.equal(app.disablePlugin('ping-plugin'), true);
    const resDisabled = await app.fetch(new Request('https://djongjs.dev/plugin-ping'));
    assert.equal(resDisabled.status, 503);

    // Re-enabled -> 200
    assert.equal(app.enablePlugin('ping-plugin'), true);
    const resReEnabled = await app.fetch(new Request('https://djongjs.dev/plugin-ping'));
    assert.equal(resReEnabled.status, 200);

    // Unplugged -> teardown runs & route/action removed (404)
    assert.equal(await app.unplug('ping-plugin'), true);
    assert.equal(tornDown, true);
    assert.deepEqual(app.listPlugins(), []);

    const resAfterUnplug = await app.fetch(new Request('https://djongjs.dev/plugin-ping'));
    assert.equal(resAfterUnplug.status, 404);
    const rpcAfterUnplug = await app.fetch(
      new Request('https://djongjs.dev/__djong/rpc/plugin.echo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ msg: 'halo' }),
      })
    );
    assert.equal(rpcAfterUnplug.status, 404);
  });

  it('installs built-in default plugins via useDefaults() and allows toggling/unplugging them', async () => {
    const app = createApp({ name: 'Defaults App' });
    apps.push(app);

    await app.useDefaults({ rateLimit: { max: 50 } });

    const names = app.listPlugins().map((p) => p.name);
    assert.deepEqual(names, ['djong:security', 'djong:rate-limit', 'djong:cors', 'djong:metrics']);

    // /__djong/metrics works and CORS header is set
    const metricsRes = await app.fetch(new Request('https://djongjs.dev/__djong/metrics'));
    assert.equal(metricsRes.status, 200);
    assert.equal(metricsRes.headers.get('access-control-allow-origin'), '*');
    assert.equal(metricsRes.headers.get('x-content-type-options'), 'nosniff');
    const metrics = await metricsRes.json();
    assert.equal(metrics.name, 'Defaults App');
    assert.equal(metrics.plugins.length, 4);

    // Disable CORS plugin at runtime
    app.disablePlugin('djong:cors');
    const noCorsRes = await app.fetch(new Request('https://djongjs.dev/__djong/metrics'));
    assert.equal(noCorsRes.headers.get('access-control-allow-origin'), null);

    // Unplug metrics plugin completely -> 404
    await app.unplug('djong:metrics');
    const goneRes = await app.fetch(new Request('https://djongjs.dev/__djong/metrics'));
    assert.equal(goneRes.status, 404);
  });
});
