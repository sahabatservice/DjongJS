import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadEnv, defineConfig, s } from '../src/index.js';
import { createStore, createClientRouter, effect } from '../src/ui/client.js';

describe('DjongJS Config (.env) & Client Store/Router', () => {
  const tempFiles = [];

  afterEach(() => {
    while (tempFiles.length) {
      fs.rmSync(tempFiles.pop(), { force: true });
    }
  });

  it('loads .env files and validates typed config with defineConfig()', () => {
    const envFile = path.join(os.tmpdir(), `djong-env-${Date.now()}.env`);
    tempFiles.push(envFile);
    fs.writeFileSync(
      envFile,
      `
# Comment line
APP_PORT="4500"
APP_SECRET='super-secret-token-123'
`
    );

    const parsed = loadEnv(envFile, false);
    assert.equal(parsed.APP_PORT, '4500');

    const cfg = defineConfig(
      s.object({
        APP_PORT: s.number().int(),
        APP_SECRET: s.string().min(10),
        APP_ENV: s.enum(['dev', 'prod']).default('dev'),
      }),
      parsed
    );
    assert.equal(cfg.APP_PORT, 4500);
    assert.equal(cfg.APP_ENV, 'dev');
    assert.ok(Object.isFrozen(cfg));

    assert.throws(() => defineConfig(s.object({ MISSING: s.string() }), {}), /Invalid configuration/);
  });

  it('provides reactive createStore() and createClientRouter()', () => {
    const store = createStore({ count: 0, user: 'guest' });
    const seen = [];
    effect(() => {
      seen.push(store.state.count);
    });

    store.set({ count: 1 });
    store.set((prev) => ({ count: prev.count + 2 }));
    assert.deepEqual(seen, [0, 1, 3]);

    const router = createClientRouter('/home');
    const paths = [];
    effect(() => {
      paths.push(router.path);
    });
    router.navigate('/settings');
    assert.deepEqual(paths, ['/home', '/settings']);
  });
});
