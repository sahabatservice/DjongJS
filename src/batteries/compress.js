import zlib from 'node:zlib';

/**
 * Zero-dependency Gzip Response Compression middleware (replaces `compression`).
 *
 * @param {Object} [options={}] - Compression configuration.
 * @param {number} [options.threshold=1024] - Minimum payload size in bytes before gzip is applied.
 * @returns {Function} DjongJS middleware function `(ctx, next) => Promise<void>`.
 */
export function compress(options = {}) {
  // Skip compression below threshold to avoid CPU cost and gzip header overhead on tiny responses.
  const threshold = options.threshold ?? 1024;

  return async (ctx, next) => {
    const acceptEnc = String(ctx.req.headers?.['accept-encoding'] || '');
    if (!acceptEnc.includes('gzip')) {
      return next();
    }

    const origJson = ctx.json.bind(ctx);
    const origHtml = ctx.html.bind(ctx);

    const sendCompressed = (contentType, buf, status) => {
      // Guard against double-writes if a handler already terminated the response.
      if (ctx.res.writableEnded) return;
      if (buf.length < threshold) {
        ctx.res.writeHead(status, { 'Content-Type': contentType });
        ctx.res.end(buf);
        return;
      }
      const gz = zlib.gzipSync(buf);
      ctx.res.writeHead(status, {
        'Content-Type': contentType,
        'Content-Encoding': 'gzip',
        // Inform shared caches that the response representation depends on Accept-Encoding.
        Vary: 'Accept-Encoding',
      });
      ctx.res.end(gz);
    };

    ctx.json = (data, status = 200) => {
      sendCompressed('application/json; charset=utf-8', Buffer.from(JSON.stringify(data), 'utf8'), status);
    };
    ctx.html = (content, status = 200) => {
      sendCompressed('text/html; charset=utf-8', Buffer.from(String(content), 'utf8'), status);
    };

    try {
      await next();
    } finally {
      // Restore original response helpers so patched closures do not leak past this middleware.
      ctx.json = origJson;
      ctx.html = origHtml;
    }
  };
}
