import { createApp } from '../src/index.js';

const requested = Number(process.argv[2] || 5000);
const iterations = Number.isSafeInteger(requested) && requested > 0
  ? Math.min(requested, 100000)
  : 5000;

const app = createApp({ name: 'benchmark' });
app.get('/ping', (ctx) => ctx.json({ ok: true }));

async function runRequest() {
  const response = await app.fetch(new Request('https://djong.benchmark/ping'));
  if (response.status !== 200) throw new Error(`Unexpected status: ${response.status}`);
  await response.arrayBuffer();
}

if (global.gc) global.gc();
const baseline = process.memoryUsage();

for (let i = 0; i < 250; i += 1) await runRequest();

const warmedStarted = process.hrtime.bigint();
for (let i = 0; i < iterations; i += 1) await runRequest();
const elapsedNs = process.hrtime.bigint() - warmedStarted;
const elapsedMs = Number(elapsedNs) / 1e6;

if (global.gc) global.gc();
const ending = process.memoryUsage();

const result = {
  runtime: 'node',
  node: process.version,
  platform: `${process.platform}-${process.arch}`,
  iterations,
  elapsedMs: Number(elapsedMs.toFixed(2)),
  requestsPerSecond: Number((iterations * 1000 / elapsedMs).toFixed(2)),
  heapGrowthBytes: Math.max(0, ending.heapUsed - baseline.heapUsed),
};

console.log(JSON.stringify(result, null, 2));
await app.close();
