import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  createApp,
  signal,
  effect,
  createRoot,
  DjongCache,
  DjongSQLite,
  rateLimit,
  createTestClient,
} from '../src/index.js';

describe('DjongJS weakness fixes (disposal, distributed hooks, SQLite table)', () => {
  it('disposes effects via dispose() and createRoot() to prevent memory leaks', () => {
    const count = signal(0);
    const log = [];

    const stop = effect(() => {
      log.push(`single:${count.value}`);
    });
    count.value = 1;
    stop();
    count.value = 2; // should NOT trigger stopped effect

    assert.deepEqual(log, ['single:0', 'single:1']);

    const rootLog = [];
    let disposeRoot;
    createRoot((dispose) => {
      disposeRoot = dispose;
      effect(() => rootLog.push(`root:${count.value}`));
    });
    count.value = 3;
    disposeRoot();
    count.value = 4; // should NOT trigger disposed root
    assert.deepEqual(rootLog, ['root:2', 'root:3']);
  });

  it('supports external distributed stores for JongCache and rateLimit()', async () => {
    const sharedMap = new Map();
    const cache = new DjongCache({
      async get(k) {
        return sharedMap.get(k);
      },
      async set(k, v) {
        sharedMap.set(k, v);
      },
      async delete(k) {
        return sharedMap.delete(k);
      },
    });

    const val = await cache.getOrSet('k1', 1000, async () => 'distributed-val');
    assert.equal(val, 'distributed-val');
    assert.equal(sharedMap.get('k1'), 'distributed-val');

    let hits = 0;
    const app = createApp();
    app.use(
      rateLimit({
        max: 2,
        store: {
          async incr() {
            hits += 1;
            return hits;
          },
        },
      })
    );
    app.get('/ok', (ctx) => ctx.json({ ok: true }));

    const client = createTestClient(app);
    assert.equal((await client.get('/ok')).status, 200);
    assert.equal((await client.get('/ok')).status, 200);
    assert.equal((await client.get('/ok')).status, 429);
  });

  it('provides ORM-lite table() CRUD on JongSQLite and blocks invalid SQL identifiers', () => {
    const sql = new DjongSQLite(':memory:');
    const users = sql.table('users', {
      id: 'INTEGER PRIMARY KEY AUTOINCREMENT',
      name: 'TEXT NOT NULL',
      role: 'TEXT NOT NULL',
    });

    const created = users.insert({ name: 'Budi', role: 'admin' });
    assert.equal(created.name, 'Budi');
    assert.equal(users.find({ role: 'admin' }).length, 1);

    const updated = users.update(created.id, { role: 'editor' });
    assert.equal(updated.role, 'editor');

    assert.equal(users.remove(created.id), true);
    assert.equal(users.find().length, 0);

    assert.throws(() => sql.table('users; DROP TABLE users;--'), /Invalid SQL identifier/);
    sql.close();
  });
});
