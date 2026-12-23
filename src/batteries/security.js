/**
 * Built-in Security Headers, SSRF Guard, Secret Redaction, CSRF, CORS, Logger & Rate Limiter
 * middlewares and utilities for DjongJS.
 * Replaces external packages like `helmet`, `cors`, and `express-rate-limit`.
 */
import crypto from 'node:crypto';
import net from 'node:net';

const SENSITIVE_KEYS = new Set([
  'password',
  'pass',
  'secret',
  'token',
  'authorization',
  'cookie',
  'set-cookie',
  'api_key',
  'apikey',
  'api-key',
  'x-api-key',
  'refresh_token',
  'refresh-token',
  'access_token',
  'access-token',
]);

/**
 * Checks whether an IPv4 address string falls within private, loopback, link-local,
 * or unspecified address ranges.
 *
 * @param {string} ip - Dotted-quad IPv4 address.
 * @returns {boolean} `true` if the IPv4 address is private or reserved.
 */
function isPrivateIPv4(ip) {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0) return true; // 0.0.0.0/8 (unspecified / "this" network)
  if (a === 127) return true; // 127.0.0.0/8 (loopback)
  if (a === 10) return true; // 10.0.0.0/8 (RFC 1918)
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 (RFC 1918)
  if (a === 192 && b === 168) return true; // 192.168.0.0/16 (RFC 1918)
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 (link-local & cloud metadata)
  return false;
}

/**
 * Expands a valid IPv6 address string (including `::` compression and embedded dotted IPv4)
 * into eight 16-bit integer groups.
 *
 * @param {string} ip - Raw IPv6 address without enclosing brackets.
 * @returns {number[]|null} Array of 8 16-bit integers, or `null` if malformed.
 */
function parseIPv6Groups(ip) {
  const zoneIdx = ip.indexOf('%');
  const clean = (zoneIdx === -1 ? ip : ip.slice(0, zoneIdx)).toLowerCase();

  let working = clean;
  // Convert embedded IPv4 suffix (e.g. ::ffff:127.0.0.1) into two hex groups.
  const lastColon = working.lastIndexOf(':');
  if (lastColon !== -1 && working.slice(lastColon + 1).includes('.')) {
    const ipv4Part = working.slice(lastColon + 1);
    const octets = ipv4Part.split('.').map(Number);
    if (octets.length !== 4 || octets.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
      return null;
    }
    const hi = ((octets[0] << 8) | octets[1]).toString(16);
    const lo = ((octets[2] << 8) | octets[3]).toString(16);
    working = `${working.slice(0, lastColon + 1)}${hi}:${lo}`;
  }

  const doubleColonParts = working.split('::');
  if (doubleColonParts.length > 2) return null;

  const left = doubleColonParts[0] ? doubleColonParts[0].split(':') : [];
  const right = doubleColonParts.length === 2 && doubleColonParts[1]
    ? doubleColonParts[1].split(':')
    : [];

  const missing = 8 - (left.length + right.length);
  if (doubleColonParts.length === 1 && missing !== 0) return null;
  if (doubleColonParts.length === 2 && missing < 1) return null;

  const full = [...left, ...Array(Math.max(0, missing)).fill('0'), ...right];
  if (full.length !== 8) return null;

  const groups = full.map((g) => parseInt(g, 16));
  if (groups.some((n) => Number.isNaN(n) || n < 0 || n > 0xffff)) return null;
  return groups;
}

/**
 * Checks whether an IPv6 address is loopback, unspecified, unique-local, link-local,
 * or wraps a private IPv4 address (IPv4-mapped / IPv4-compatible).
 *
 * @param {string} ip - Raw IPv6 address without enclosing brackets.
 * @returns {boolean} `true` if the IPv6 address is private or reserved.
 */
function isPrivateIPv6(ip) {
  const groups = parseIPv6Groups(ip);
  if (!groups) return true;

  // :: (unspecified) and ::1 (loopback)
  const firstSevenZero = groups.slice(0, 7).every((g) => g === 0);
  if (firstSevenZero && (groups[7] === 0 || groups[7] === 1)) return true;

  // fc00::/7 (unique local addresses)
  if ((groups[0] & 0xfe00) === 0xfc00) return true;

  // fe80::/10 (link-local addresses)
  if ((groups[0] & 0xffc0) === 0xfe80) return true;

  // IPv4-mapped IPv6 (::ffff:0:0/96)
  const isIpv4Mapped =
    groups[0] === 0 &&
    groups[1] === 0 &&
    groups[2] === 0 &&
    groups[3] === 0 &&
    groups[4] === 0 &&
    groups[5] === 0xffff;

  // IPv4-compatible IPv6 (::/96 excluding :: and ::1)
  const isIpv4Compat =
    groups[0] === 0 &&
    groups[1] === 0 &&
    groups[2] === 0 &&
    groups[3] === 0 &&
    groups[4] === 0 &&
    groups[5] === 0;

  if (isIpv4Mapped || isIpv4Compat) {
    const ipv4 = [
      (groups[6] >> 8) & 0xff,
      groups[6] & 0xff,
      (groups[7] >> 8) & 0xff,
      groups[7] & 0xff,
    ].join('.');
    return isPrivateIPv4(ipv4);
  }

  return false;
}

/**
 * Validates that a URL is safe for server-side outbound requests (SSRF guard).
 * Allows only `http:` and `https:` schemes and rejects localhost, `.local`, private IPv4
 * ranges, cloud metadata endpoints (`169.254.0.0/16`), and private/mapped IPv6 addresses.
 *
 * @param {string} rawUrl - Candidate destination URL.
 * @param {object} [opts={}] - Validation options.
 * @param {boolean} [opts.allowPrivateUrls=false] - When `true`, skips private host/IP checks while still enforcing `http:`/`https:`.
 * @returns {boolean} `true` when the URL passes SSRF validation.
 */
export function isSafeExternalUrl(rawUrl, opts = {}) {
  if (!rawUrl || typeof rawUrl !== 'string') return false;

  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return false;
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return false;
  }

  if (opts.allowPrivateUrls === true) {
    return true;
  }

  // Strip IPv6 brackets and trailing DNS root dot before host inspection.
  let host = parsed.hostname.toLowerCase();
  if (host.startsWith('[') && host.endsWith(']')) {
    host = host.slice(1, -1);
  }
  const normalizedHost = host.endsWith('.') ? host.slice(0, -1) : host;

  if (!normalizedHost) return false;
  if (
    normalizedHost === 'localhost' ||
    normalizedHost.endsWith('.localhost') ||
    normalizedHost.endsWith('.local') ||
    normalizedHost === 'metadata.google.internal' ||
    normalizedHost === 'metadata.goog'
  ) {
    return false;
  }

  const ipVersion = net.isIP(normalizedHost);
  if (ipVersion === 4) {
    return !isPrivateIPv4(normalizedHost);
  }
  if (ipVersion === 6) {
    return !isPrivateIPv6(normalizedHost);
  }

  return true;
}

/**
 * Recursively clones a value and masks values under sensitive keys (such as passwords,
 * tokens, cookies, and API keys) with `"[REDACTED]"`.
 *
 * @param {*} value - Input object, array, or primitive to sanitize.
 * @param {WeakSet<object>} [seen] - Internal cycle tracker.
 * @returns {*} Sanitized copy safe for logging.
 */
export function redactSecrets(value, seen = new WeakSet()) {
  if (value === null || value === undefined || typeof value !== 'object') {
    return value;
  }
  if (seen.has(value)) {
    return '[Circular]';
  }
  seen.add(value);

  if (Array.isArray(value)) {
    return value.map((item) => redactSecrets(item, seen));
  }

  const out = {};
  for (const [key, val] of Object.entries(value)) {
    if (SENSITIVE_KEYS.has(key.toLowerCase())) {
      out[key] = '[REDACTED]';
    } else {
      out[key] = redactSecrets(val, seen);
    }
  }
  return out;
}

/**
 * Middleware that sets standard HTTP security headers on every response, with optional
 * Content-Security-Policy (including per-request cryptographic nonces) and HSTS support.
 *
 * @param {object} [opts={}] - Security header options and/or custom header overrides.
 * @param {boolean|string} [opts.csp] - Set `true` for a strict nonce-based CSP (`ctx.cspNonce`), or pass a custom policy string.
 * @param {boolean|string|number} [opts.hsts] - Set `true` for `max-age=31536000; includeSubDomains`, or pass a custom directive/max-age.
 * @returns {(ctx: object, next: Function) => Promise<void>} DjongJS middleware function.
 */
export function secureHeaders(opts = {}) {
  const { csp, hsts, ...custom } = opts || {};

  const headers = {
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Cross-Origin-Opener-Policy': 'same-origin',
    'X-DNS-Prefetch-Control': 'off',
    'Permissions-Policy': 'geolocation=(), microphone=(), camera=()',
    ...custom,
  };

  if (hsts === true) {
    headers['Strict-Transport-Security'] = 'max-age=31536000; includeSubDomains';
  } else if (typeof hsts === 'string' && hsts.trim()) {
    headers['Strict-Transport-Security'] = hsts.trim();
  } else if (typeof hsts === 'number' && Number.isFinite(hsts) && hsts >= 0) {
    headers['Strict-Transport-Security'] = `max-age=${Math.floor(hsts)}; includeSubDomains`;
  }

  return async (ctx, next) => {
    for (const [k, v] of Object.entries(headers)) {
      ctx.res.setHeader(k, v);
    }

    if (csp === true) {
      const nonce = crypto.randomBytes(16).toString('base64');
      ctx.cspNonce = nonce;
      ctx.res.setHeader(
        'Content-Security-Policy',
        `default-src 'self'; script-src 'self' 'nonce-${nonce}'; style-src 'self' 'nonce-${nonce}'; img-src 'self' data:; object-src 'none'; base-uri 'self'; frame-ancestors 'none'`
      );
    } else if (typeof csp === 'string' && csp.trim()) {
      let policy = csp.trim();
      if (policy.includes('{nonce}')) {
        const nonce = crypto.randomBytes(16).toString('base64');
        ctx.cspNonce = nonce;
        policy = policy.replaceAll('{nonce}', nonce);
      }
      ctx.res.setHeader('Content-Security-Policy', policy);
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
 * Request logging middleware that records HTTP method, URL, status code, elapsed duration,
 * and optional redacted request headers/metadata.
 *
 * @param {((message: string, meta?: object) => void) | object} [fn=console.log] - Output function or options object `{ fn, includeHeaders, meta }`.
 * @param {object} [opts={}] - Optional logger settings when `fn` is a function.
 * @param {boolean} [opts.includeHeaders=false] - When `true`, logs request headers with sensitive keys redacted.
 * @param {object | ((ctx: object) => object)} [opts.meta] - Extra metadata object or extractor function (redacted before logging).
 * @returns {(ctx: object, next: Function) => Promise<void>} DjongJS middleware function.
 */
export function logger(fn = console.log, opts = {}) {
  let logFn = fn;
  let options = opts;
  if (fn && typeof fn === 'object') {
    options = fn;
    logFn = options.fn ?? console.log;
  }
  const includeHeaders = Boolean(options.includeHeaders);
  const metaOption = options.meta;

  return async (ctx, next) => {
    const start = Date.now();
    await next();
    const ms = Date.now() - start;
    const baseLine = `[DjongJS] ${ctx.req.method} ${ctx.req.url} -> ${ctx.res.statusCode} (${ms}ms)`;

    if (!includeHeaders && !metaOption) {
      logFn(baseLine);
      return;
    }

    const rawMeta = {};
    if (includeHeaders) {
      rawMeta.headers = ctx.req.headers || {};
    }
    if (metaOption) {
      const extra = typeof metaOption === 'function' ? metaOption(ctx) : metaOption;
      if (extra && typeof extra === 'object') {
        Object.assign(rawMeta, extra);
      }
    }

    const safeMeta = redactSecrets(rawMeta);
    logFn(`${baseLine} ${JSON.stringify(safeMeta)}`, safeMeta);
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
        ? [...allowedOrigins].some((allowed) => {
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
