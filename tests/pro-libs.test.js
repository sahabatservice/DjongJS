import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DjongEvents, DjongWebhooks, toCsv, toNdjson, queryData } from '../src/index.js';

describe('DjongJS pro libraries (Events, Webhooks, CSV/NDJSON, Query)', () => {
  it('supports wildcard pub/sub via DjongEvents', async () => {
    const bus = new DjongEvents();
    const log = [];

    bus.on('orders.*', (p, evt) => log.push(`${evt}:${p.id}`));
    bus.once('orders.paid', (p) => log.push(`once:${p.id}`));

    bus.emit('orders.paid', { id: 1 });
    bus.emit('orders.paid', { id: 2 });

    assert.deepEqual(log, ['orders.paid:1', 'once:1', 'orders.paid:2']);
  });

  it('signs and verifies HMAC-SHA256 webhooks with replay protection', () => {
    const payload = { event: 'invoice.paid', amount: 50000 };
    const now = 1_700_000_000;
    const header = DjongWebhooks.sign(payload, 'whsec_test', now);

    assert.equal(DjongWebhooks.verify(payload, header, 'whsec_test', 300, now + 10), true);
    assert.equal(DjongWebhooks.verify(payload, header, 'wrong_secret', 300, now + 10), false);
    assert.equal(DjongWebhooks.verify(payload, header, 'whsec_test', 300, now + 600), false); // expired
  });

  it('exports RFC 4180 CSV (with formula-injection guard) and NDJSON', () => {
    const rows = [
      { name: 'Budi, Jr', formula: '=SUM(A1:A2)' },
      { name: 'Sari', formula: 'ok' },
    ];
    const csv = toCsv(rows, ['name', 'formula']);
    assert.equal(csv, 'name,formula\n"Budi, Jr",\'=SUM(A1:A2)\nSari,ok\n');

    const ndjson = toNdjson(rows);
    assert.equal(ndjson.split('\n').filter(Boolean).length, 2);
  });

  it('filters, searches, sorts, projects, and paginates with queryData()', () => {
    const products = [
      { id: 1, name: 'Kapal Kayu', cat: 'ship', price: 300 },
      { id: 2, name: 'Layar Djong', cat: 'ship', price: 150 },
      { id: 3, name: 'Kompas', cat: 'nav', price: 90 },
    ];

    const res = queryData(products, {
      where: { cat: 'ship' },
      search: 'djong',
      searchFields: ['name'],
      orderBy: 'price:asc',
      select: ['id', 'name'],
      page: 1,
      limit: 10,
    });

    assert.deepEqual(res.data, [{ id: 2, name: 'Layar Djong' }]);
    assert.equal(res.meta.total, 1);
  });
});
