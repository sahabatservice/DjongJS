import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createApp, registerDbDriver, listRegisteredDrivers, connectDatabase } from '../src/index.js';

describe('DjongJS universal database adapters', () => {
  const apps = [];

  afterEach(async () => {
    while (apps.length) {
      await apps.pop().close();
    }
  });

  it('connects to built-in sqlite:// and memory:// via unified interface', async () => {
    const app = createApp();
    apps.push(app);

    const sqlConn = await app.connectDb('primary', 'sqlite://:memory:');
    await sqlConn.migrate([
      { id: '001_init', sql: 'CREATE TABLE metrics (id INTEGER PRIMARY KEY, label TEXT);' },
    ]);
    await sqlConn.exec('INSERT INTO metrics (label) VALUES (?)', ['hits']);
    const rows = await sqlConn.query('SELECT label FROM metrics');

    assert.equal(await sqlConn.ping(), true);
    assert.deepEqual(rows, [{ label: 'hits' }]);

    const memConn = await app.connectDb('cache_db', 'memory://');
    await memConn.exec('events', { type: 'signup' });
    const events = await memConn.query('events', { type: 'signup' });
    assert.equal(events.length, 1);
    assert.equal(await memConn.ping(), true);
  });

  it('connects to HTTPS SQL databases via https+sql:// using native fetch', async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async (url, init) => {
      assert.equal(url, 'https://turso.local/v1/sql');
      assert.equal(init.headers.Authorization, 'Bearer secret-tok');
      const body = JSON.parse(init.body);
      assert.equal(body.query, 'SELECT 1 AS n');
      return new Response(JSON.stringify([{ n: 1 }]), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    };

    try {
      const conn = await connectDatabase('https+sql://turso.local/v1/sql', { token: 'secret-tok' });
      const rows = await conn.query('SELECT 1 AS n');
      assert.deepEqual(rows, [{ n: 1 }]);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('rejects plaintext HTTP SQL by default', async () => {
    await assert.rejects(
      () => connectDatabase('http+sql://turso.local/v1/sql', { token: 'secret-tok' }),
      /http\+sql:\/\/ is insecure/
    );
  });

  it('supports custom drivers (Postgres, MongoDB, Redis, etc.) and closes them cleanly', async () => {
    let closed = false;
    registerDbDriver('postgres', async (uri) => ({
      uri,
      async query(sql) {
        return [{ sql, engine: 'postgres' }];
      },
      async close() {
        closed = true;
      },
    }));

    assert.ok(listRegisteredDrivers().includes('postgres'));

    const app = createApp();
    await app.connectDb('pg', 'postgres://user:pass@localhost:5432/app');
    app.get('/pg-test', async (ctx) => {
      const rows = await ctx.dbs.get('pg').query('SELECT NOW()');
      ctx.json({ rows });
    });

    const res = await app.fetch(new Request('https://djongjs.dev/pg-test'));
    const body = await res.json();
    assert.equal(body.rows[0].engine, 'postgres');

    await app.close();
    assert.equal(closed, true);
  });

  it('gives clear driver instructions when an unregistered external DB URI is used', async () => {
    await assert.rejects(
      () => connectDatabase('mysql://root@localhost:3306/app'),
      /Install mysql2 and register it via registerDbDriver\('mysql'/
    );
  });
});
