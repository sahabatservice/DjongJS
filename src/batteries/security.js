/**
 * Built-in Security Headers, CSRF, CORS, Logger & Rate Limiter middlewares for DjongJS.
 * Replaces external packages like `helmet`, `cors`, and `express-rate-limit`.
 */

/**
 * Middleware that sets standard HTTP security headers on every response.
 *
 * @param {Record<string, string>} [custom={}] - Custom headers to override or extend defaults.
 * @returns {(ctx: object, next: Function) => Promise<void>} DjongJS middleware function.
 */
export function secureHeaders(custom = {}) {
  const headers = {
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Cross-Origin-Opener-Policy': 'same-origin',
    'X-DNS-Prefetch-Control': 'off',
    'Permissions-Policy': 'geolocation=(), microphone=(), camera=()',
    ...custom,
  };

  return async (ctx, next) => {
    for (const [k, v] of Object.entries(headers)) {
      ctx.res.setHeader(k, v);
    }
    await next();
  };
}

/**
 * Fixed-window IP rate limiting middleware with bounded in-memory storage or external store support.
 *
 * @param {object} [options={}] - Rate limiter configuration.
 * @param {number} [options.windowMs=60000] - Duration of the rate-limit window in milliseconds.
 * @param {number} [options.max=100] - Maximum requests allowed per IP within a window.
 * @param {number} [options.maxEntries=10000] - Cap on tracked in-memory IP buckets to bound memory usage.
 * @param {{ incr: (key: string, windowMs: number) => Promise<number> } | null} [options.store=null] - Optional external counter store.
 * @returns {(ctx: object, next: Function) => Promise<void>} DjongJS middleware function.
 */
export function rateLimit(options = {}) {
  const windowMs = options.windowMs ?? 60_000;
  const max = options.max ?? 100;
  const maxEntries = options.maxEntries ?? 10_000;
  const trustProxy = options.trustProxy ?? false;
  const externalStore = options.store ?? null;
  const buckets = new Map();

  // Evict expired windows first, then drop the oldest entry if still at capacity to prevent unbounded memory growth.
  function pruneBuckets(now) {
    for (const [key, b] of buckets.entries()) {
      if (now - b.start >= windowMs) {
        buckets.delete(key);
      }
    }
    if (buckets.size >= maxEntries) {
      // Map iterates in insertion order, so the first key is the oldest bucket.
      const oldestKey = buckets.keys().next().value;
      if (oldestKey !== undefined) buckets.delete(oldestKey);
    }
  }

  return async (ctx, next) => {
    // Only trust X-Forwarded-For when explicitly behind a trusted reverse proxy to prevent IP spoofing.
    const ip =
      (trustProxy ? ctx.req.headers['x-forwarded-for']?.split(',')[0]?.trim() : null) ||
      ctx.req.socket?.remoteAddress ||
      'unknown';

    let count;
    if (externalStore) {
      count = await externalStore.incr(ip, windowMs);
    } else {
      const now = Date.now();
      let bucket = buckets.get(ip);
      if (!bucket || now - bucket.start >= windowMs) {
        if (!bucket && buckets.size >= maxEntries) {
          pruneBuckets(now);
        }
        bucket = { start: now, count: 0 };
        buckets.set(ip, bucket);
      }
      bucket.count += 1;
      count = bucket.count;
    }

    const remaining = Math.max(0, max - count);
    ctx.res.setHeader('X-RateLimit-Limit', String(max));
    ctx.res.setHeader('X-RateLimit-Remaining', String(remaining));

    if (count > max) {
      ctx.json({ ok: false, error: 'Too many requests, please try again later.' }, 429);
      return;
    }

    await next();
  };
}

/**
 * Middleware that configures Cross-Origin Resource Sharing (CORS) headers and handles preflight requests.
 *
 * @param {object} [options={}] - CORS configuration options.
 * @param {string} [options.origin='*'] - Allowed origin value for `Access-Control-Allow-Origin`.
 * @param {string} [options.methods='GET, POST, PUT, PATCH, DELETE, OPTIONS'] - Allowed HTTP methods.
 * @param {string} [options.headers='Content-Type, Authorization'] - Allowed request headers.
 * @param {boolean} [options.credentials=false] - Whether to send `Access-Control-Allow-Credentials: true`.
 * @returns {(ctx: object, next: Function) => Promise<void>} DjongJS middleware function.
 */
export function cors(options = {}) {
  const origin = options.origin ?? '*';
  const methods = options.methods ?? 'GET, POST, PUT, PATCH, DELETE, OPTIONS';
  const headers = options.headers ?? 'Content-Type, Authorization';
  const credentials = options.credentials ?? false;

  return async (ctx, next) => {
    ctx.res.setHeader('Access-Control-Allow-Origin', origin);
    ctx.res.setHeader('Access-Control-Allow-Methods', methods);
    ctx.res.setHeader('Access-Control-Allow-Headers', headers);
    if (credentials) {
      ctx.res.setHeader('Access-Control-Allow-Credentials', 'true');
    }
    // Short-circuit CORS preflight checks so downstream routes do not execute for OPTIONS.
    if (ctx.req.method === 'OPTIONS') {
      ctx.res.writeHead(204);
      ctx.res.end();
      return;
    }
    await next();
  };
}

/**
 * Request logging middleware that records HTTP method, URL, status code, and elapsed duration.
 *
 * @param {(message: string) => void} [fn=console.log] - Output function invoked with each formatted log line.
 * @returns {(ctx: object, next: Function) => Promise<void>} DjongJS middleware function.
 */
export function logger(fn = console.log) {
  return async (ctx, next) => {
    const start = Date.now();
    await next();
    const ms = Date.now() - start;
    fn(`[DjongJS] ${ctx.req.method} ${ctx.req.url} -> ${ctx.res.statusCode} (${ms}ms)`);
  };
}

/**
 * CSRF protection middleware: verifies Origin on state-changing requests.
 *
 * @param {object} [options={}] - CSRF check configuration.
 * @param {string[]} [options.allowedOrigins] - Explicit allowlist of full Origin URLs; defaults to same-host check.
 * @returns {(ctx: object, next: Function) => Promise<void>} DjongJS middleware function.
 */
export function csrfProtection(options = {}) {
  const safeMethods = new Set(['GET', 'HEAD', 'OPTIONS']);
  const allowedOrigins = options.allowedOrigins ? new Set(options.allowedOrigins) : null;

  return async (ctx, next) => {
    const method = (ctx.req.method || 'GET').toUpperCase();
    // Safe/read-only HTTP methods do not mutate state and are exempt from Origin checks.
    if (safeMethods.has(method)) {
      return next();
    }

    const origin = ctx.req.headers?.origin;
    const referer = ctx.req.headers?.referer;
    const host = ctx.req.headers?.host;

    // Validate Origin or Referer when present.
    if (origin) {
      let originHost = '';
      try {
        originHost = new URL(origin).host;
      } catch {
        ctx.json({ ok: false, error: 'Invalid Origin header' }, 403);
        return;
      }
      const isAllowed = allowedOrigins ? allowedOrigins.has(origin) : originHost === host;
      if (!isAllowed) {
        ctx.json({ ok: false, error: 'CSRF check failed: Origin mismatch' }, 403);
        return;
      }
    } else if (referer) {
      let refererHost = '';
      try {
        refererHost = new URL(referer).host;
      } catch {
        ctx.json({ ok: false, error: 'Invalid Referer header' }, 403);
        return;
      }
      const isAllowed = allowedOrigins
        ? allowedOrigins.some((allowed) => {
            try {
              return new URL(allowed).host === refererHost;
            } catch {
              return false;
            }
          })
        : refererHost === host;
      if (!isAllowed) {
        ctx.json({ ok: false, error: 'CSRF check failed: Referer mismatch' }, 403);
        return;
      }
    } else if (
      !options.allowMissingOrigin &&
      ctx.req.headers?.cookie
    ) {
      ctx.json({ ok: false, error: 'CSRF check failed: Missing Origin header' }, 403);
      return;
    }

    await next();
  };
}
