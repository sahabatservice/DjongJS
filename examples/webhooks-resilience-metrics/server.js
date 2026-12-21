/**
 * DjongJS Example: Webhooks, Resilience, Metrics, Studio, and MCP
 *
 * Demonstrates zero-dependency production observability and integration primitives:
 * - HMAC-SHA256 webhook signing, verification, and replay-window protection (`DjongWebhooks`)
 * - Upstream fault isolation with fallback (`CircuitBreaker`)
 * - Prometheus metrics collection (`createTelemetry` + `GET /__djong/metrics`)
 * - Built-in runtime inspector dashboard (`GET /__djong/studio`)
 * - Built-in stateless HTTP MCP server (`app.enableMcp()` + `POST /__djong/mcp`)
 *
 * Run:
 *   node examples/webhooks-resilience-metrics/server.js
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CircuitBreaker,
  createApp,
  createTelemetry,
  DjongWebhooks,
  s,
} from '../../src/index.js';

const WEBHOOK_SECRET =
  process.env.WEBHOOK_SECRET || 'whsec_demo_djongjs_signing_secret';
const MCP_AUTH_TOKEN =
  process.env.MCP_TOKEN || 'djongjs-demo-mcp-token';

export const app = createApp({
  name: 'DjongJS Webhooks, Resilience & Metrics Example',
});

// 1. Enable built-in Prometheus telemetry middleware and expose /__djong/metrics.
export const telemetry = createTelemetry('djongjs_webhooks_demo');
app.use(telemetry.middleware());

app.get('/__djong/metrics', (ctx) => {
  ctx.res.writeHead(200, {
    'Content-Type': 'text/plain; version=0.0.4; charset=utf-8',
  });
  ctx.res.end(telemetry.toPrometheus());
});

// 2. Enable built-in Model Context Protocol (MCP) server at POST /__djong/mcp.
app.enableMcp({ authToken: MCP_AUTH_TOKEN });

// 3. Configure a CircuitBreaker around a simulated external partner API.
let upstreamCalls = 0;

async function callPartnerService(shouldFail) {
  upstreamCalls += 1;
  if (shouldFail) {
    throw new Error('Simulated upstream partner timeout');
  }
  return {
    source: 'live-partner',
    callNumber: upstreamCalls,
    timestamp: new Date().toISOString(),
  };
}

export const upstreamBreaker = new CircuitBreaker(callPartnerService, {
  failureThreshold: 3,
  resetTimeoutMs: 5000,
  fallback: () => ({
    source: 'cached-fallback',
    degraded: true,
    breakerState: upstreamBreaker.state,
    timestamp: new Date().toISOString(),
  }),
});

// Register an RPC action so both /__djong/studio and /__djong/mcp expose a callable tool.
app.action(
  'webhooks.signTestEvent',
  s.object({
    event: s.string().min(1),
    orderId: s.string().min(1),
  }),
  async (input) => {
    const payload = {
      event: input.event,
      orderId: input.orderId,
      issuedAt: new Date().toISOString(),
    };
    const signature = DjongWebhooks.sign(payload, WEBHOOK_SECRET);
    return { payload, signature };
  }
);

// Track verified webhook events in memory for demonstration.
const receivedWebhooks = [];

app.get('/', (ctx) => {
  ctx.json({
    ok: true,
    service: app.name,
    endpoints: {
      signWebhook: 'POST /api/webhooks/sign',
      receiveWebhook: 'POST /api/webhooks/receive',
      listWebhooks: 'GET /api/webhooks',
      upstreamCall: 'GET /api/upstream?fail=0',
      upstreamStatus: 'GET /api/upstream/status',
      metrics: 'GET /__djong/metrics',
      studio: 'GET /__djong/studio',
      mcp: 'POST /__djong/mcp',
    },
  });
});

// Helper endpoint that signs a JSON payload using DjongWebhooks.sign().
app.post('/api/webhooks/sign', (ctx) => {
  const payload = ctx.body && Object.keys(ctx.body).length > 0
    ? ctx.body
    : { event: 'invoice.paid', amount: 4200, currency: 'USD' };
  const timestamp = ctx.query.timestamp ? Number(ctx.query.timestamp) : undefined;
  const signature = DjongWebhooks.sign(payload, WEBHOOK_SECRET, timestamp);

  ctx.json({
    ok: true,
    headerName: 'X-Djong-Signature',
    signature,
    payload,
  });
});

// Receiver endpoint verifying HMAC-SHA256 signature and 300-second replay protection window.
app.post('/api/webhooks/receive', (ctx) => {
  const signature = ctx.req.headers['x-djong-signature'];
  const payload = ctx.body || {};

  const valid = DjongWebhooks.verify(payload, signature, WEBHOOK_SECRET, {
    maxAgeSeconds: 300,
  });

  if (!valid) {
    ctx.json(
      {
        ok: false,
        error: 'Invalid webhook signature or timestamp outside replay window.',
      },
      401
    );
    return;
  }

  const record = {
    id: `evt_${receivedWebhooks.length + 1}`,
    receivedAt: new Date().toISOString(),
    payload,
  };
  receivedWebhooks.push(record);
  ctx.json({ ok: true, accepted: record });
});

// Lists recently verified webhooks.
app.get('/api/webhooks', (ctx) => {
  ctx.json({
    ok: true,
    count: receivedWebhooks.length,
    events: receivedWebhooks,
  });
});

// Calls the simulated upstream service through the CircuitBreaker (?fail=1 triggers errors).
app.get('/api/upstream', async (ctx) => {
  const shouldFail = ctx.query.fail === '1' || ctx.query.fail === 'true';
  const data = await upstreamBreaker.exec(shouldFail);

  ctx.json({
    ok: !data.degraded,
    breaker: {
      state: upstreamBreaker.state,
      failures: upstreamBreaker.failures,
      failureThreshold: upstreamBreaker.failureThreshold,
    },
    data,
  });
});

// Inspects the current CircuitBreaker state without triggering a call.
app.get('/api/upstream/status', (ctx) => {
  ctx.json({
    ok: true,
    state: upstreamBreaker.state,
    failures: upstreamBreaker.failures,
    failureThreshold: upstreamBreaker.failureThreshold,
    resetTimeoutMs: upstreamBreaker.resetTimeoutMs,
  });
});

// Only bind a TCP port when executed directly as the main entry script.
const isMain =
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain && process.env.DJONG_INSPECT_ONLY !== '1') {
  const info = await app.listen(Number(process.env.PORT || 3000));
  console.log(`[DjongJS] Webhooks, Resilience & Metrics example listening at ${info.url}`);
  console.log(`[DjongJS] Studio dashboard: ${info.url}/__djong/studio`);
  console.log(`[DjongJS] Prometheus metrics: ${info.url}/__djong/metrics`);
  console.log(`[DjongJS] MCP endpoint: POST ${info.url}/__djong/mcp (Bearer ${MCP_AUTH_TOKEN})`);
}
