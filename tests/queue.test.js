import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DjongJobs } from '../src/index.js';

describe('DjongJS complete background queue (DjongJobs)', () => {
  it('enforces concurrency limits and respects job priority', async () => {
    const queue = new DjongJobs({ concurrency: 1 });
    const order = [];

    queue.define('work', async (payload) => {
      await new Promise((r) => setTimeout(r, 15));
      order.push(payload.label);
      return payload.label;
    });

    queue.pause();
    const pLow = queue.enqueue('work', { label: 'low' }, { priority: 1 });
    const pHigh = queue.enqueue('work', { label: 'high' }, { priority: 10 });
    const pMid = queue.enqueue('work', { label: 'mid' }, { priority: 5 });

    assert.equal(queue.stats().paused, true);
    assert.equal(queue.stats().queued, 3);

    queue.resume();
    await Promise.all([pLow, pHigh, pMid]);

    assert.deepEqual(order, ['high', 'mid', 'low']);
    assert.equal(queue.stats().completed, 3);
  });

  it('enforces per-job timeoutMs', async () => {
    const queue = new DjongJobs();
    queue.define('slow', async () => {
      await new Promise((r) => setTimeout(r, 120));
      return 'done';
    });

    await assert.rejects(
      () => queue.enqueue('slow', {}, { retries: 0, timeoutMs: 25 }),
      /timed out after 25ms/
    );
  });

  it('moves exhausted jobs to Dead Letter Queue and supports retryDeadLetter()', async () => {
    const queue = new DjongJobs();
    let shouldFail = true;
    const events = [];

    queue.on('dead', (job) => events.push(`dead:${job.id}`));
    queue.on('completed', (job) => events.push(`completed:${job.id}`));

    queue.define('sync', async (payload) => {
      if (shouldFail) throw new Error('upstream down');
      return { synced: payload.item };
    });

    await assert.rejects(
      () => queue.enqueue('sync', { item: 'order-1' }, { retries: 1, backoffMs: 10 }),
      /upstream down/
    );

    const dlq = queue.listDeadLetter();
    assert.equal(dlq.length, 1);
    assert.equal(dlq[0].status, 'failed');
    assert.ok(events.some((e) => e.startsWith('dead:')));

    // Fix upstream and retry from DLQ
    shouldFail = false;
    const recovered = await queue.retryDeadLetter(dlq[0].id);
    assert.deepEqual(recovered, { synced: 'order-1' });
    assert.equal(queue.listDeadLetter().length, 0);
    assert.ok(events.some((e) => e.startsWith('completed:')));
  });
});
