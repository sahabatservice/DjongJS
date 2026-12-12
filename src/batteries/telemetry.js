import crypto from 'node:crypto';

/**
 * Built-in Observability, Request Tracing & Prometheus Metrics for DjongJS.
 *
 * @param {string} [appName='djongjs'] - Application label attached to exported Prometheus metrics.
 * @returns {{ middleware: Function, toPrometheus: Function, stats: object }} Telemetry helpers and live counters.
 */
export function createTelemetry(appName = 'djongjs') {
  const stats = {
    requestsTotal: 0,
    errorsTotal: 0,
    totalDurationMs: 0,
    byStatus: new Map(),
  };

  function middleware() {
    return async (ctx, next) => {
      // Preserve caller-supplied trace ID when present; otherwise generate a compact 12-char ID.
      const requestId = ctx.req.headers?.['x-request-id'] || crypto.randomUUID().slice(0, 12);
      ctx.requestId = requestId;
      ctx.res.setHeader('X-Request-Id', requestId);

      // Use high-resolution monotonic clock to avoid wall-clock skew in latency measurement.
      const start = performance.now();
      await next();
      const durationMs = performance.now() - start;

      const status = ctx.res.statusCode || 200;
      stats.requestsTotal += 1;
      stats.totalDurationMs += durationMs;
      if (status >= 500) stats.errorsTotal += 1;
      stats.byStatus.set(status, (stats.byStatus.get(status) || 0) + 1);
    };
  }

  function toPrometheus() {
    const mem = process.memoryUsage();
    // Format counters and gauges in Prometheus text exposition format.
    const lines = [
      `# HELP djong_requests_total Total HTTP requests processed`,
      `# TYPE djong_requests_total counter`,
      `djong_requests_total{app="${appName}"} ${stats.requestsTotal}`,
      `# HELP djong_errors_total Total 5xx responses`,
      `# TYPE djong_errors_total counter`,
      `djong_errors_total{app="${appName}"} ${stats.errorsTotal}`,
      `# HELP djong_memory_rss_bytes Process RSS memory in bytes`,
      `# TYPE djong_memory_rss_bytes gauge`,
      `djong_memory_rss_bytes{app="${appName}"} ${mem.rss}`,
    ];
    for (const [code, count] of stats.byStatus.entries()) {
      lines.push(`djong_http_status_total{app="${appName}",status="${code}"} ${count}`);
    }
    return lines.join('\n') + '\n';
  }

  return { middleware, toPrometheus, stats };
}
