import crypto from 'node:crypto';
import { isSafeExternalUrl } from './security.js';

/**
 * Zero-dependency Webhook Signer, Verifier & SSRF-Protected Sender (HMAC-SHA256 + replay protection).
 * Useful for Stripe, GitHub, Midtrans, Xendit, and custom webhook integrations.
 */
export const DjongWebhooks = {
  /**
   * Generates a timestamped `t=...,v1=...` HMAC-SHA256 signature header for a webhook payload.
   *
   * @param {string|object} payload - Raw body string or JSON-serializable payload.
   * @param {string} secret - Shared webhook signing secret.
   * @param {number} [timestamp] - Unix timestamp in seconds; defaults to current time.
   * @returns {string} Formatted signature header value.
   */
  sign(payload, secret, timestamp = Math.floor(Date.now() / 1000)) {
    const body = typeof payload === 'string' ? payload : JSON.stringify(payload);
    // Bind timestamp into the signed message so signatures cannot be replayed at a different time.
    const sig = crypto
      .createHmac('sha256', String(secret))
      .update(`${timestamp}.${body}`)
      .digest('hex');
    return `t=${timestamp},v1=${sig}`;
  },

  /**
   * Verifies a webhook signature header using replay-window checks and constant-time comparison.
   *
   * @param {string|object} payload - Raw body string or JSON-serializable payload.
   * @param {string} header - Incoming `t=...,v1=...` signature header.
   * @param {string} secret - Shared webhook signing secret.
   * @param {number|{ maxAgeSeconds?: number, toleranceSeconds?: number, nowSeconds?: number }} [toleranceOrOpts=300] - Maximum allowed clock skew / age in seconds, or options object.
   * @param {number} [nowSeconds] - Current Unix timestamp in seconds (injectable for testing).
   * @returns {boolean} `true` if the signature is valid and within the replay tolerance window.
   */
  verify(payload, header, secret, toleranceOrOpts = 300, nowSeconds) {
    if (!header || typeof header !== 'string') return false;

    let maxAgeSeconds = 300;
    let now = nowSeconds ?? Math.floor(Date.now() / 1000);
    if (toleranceOrOpts && typeof toleranceOrOpts === 'object') {
      maxAgeSeconds = toleranceOrOpts.maxAgeSeconds ?? toleranceOrOpts.toleranceSeconds ?? 300;
      if (toleranceOrOpts.nowSeconds !== undefined) {
        now = toleranceOrOpts.nowSeconds;
      }
    } else if (typeof toleranceOrOpts === 'number') {
      maxAgeSeconds = toleranceOrOpts;
    }

    const parts = Object.fromEntries(
      header.split(',').map((p) => {
        const [k, v] = p.split('=');
        return [k?.trim(), v?.trim()];
      })
    );

    const ts = Number(parts.t);
    const sig = parts.v1;
    if (!ts || !sig) return false;
    // Reject expired or far-future timestamps to mitigate replay attacks.
    if (Math.abs(now - ts) > maxAgeSeconds) return false;

    const body = typeof payload === 'string' ? payload : JSON.stringify(payload);
    const expected = crypto
      .createHmac('sha256', String(secret))
      .update(`${ts}.${body}`)
      .digest('hex');

    const a = Buffer.from(sig, 'utf8');
    const b = Buffer.from(expected, 'utf8');
    // timingSafeEqual throws on mismatched lengths; check length before constant-time comparison.
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  },

  /**
   * Signs and delivers a webhook payload over HTTP POST while enforcing SSRF URL validation.
   *
   * @param {string} url - Destination webhook URL.
   * @param {string|object} payload - Raw body string or JSON-serializable payload.
   * @param {string} secret - Shared webhook signing secret.
   * @param {object} [opts={}] - Delivery options.
   * @param {boolean} [opts.allowPrivateUrls=false] - Bypass SSRF private-network blocking (e.g. for local testing).
   * @param {string} [opts.signatureHeader='X-Djong-Signature'] - Header name carrying the HMAC signature.
   * @param {Record<string, string>} [opts.headers={}] - Additional HTTP headers to include.
   * @param {number} [opts.timestamp] - Optional Unix timestamp in seconds for signing.
   * @param {typeof fetch} [opts.fetch] - Optional custom fetch implementation.
   * @returns {Promise<Response>} The HTTP response returned by `fetch()`.
   * @throws {Error} When the destination URL is rejected by the SSRF guard.
   */
  async send(url, payload, secret, opts = {}) {
    if (!opts.allowPrivateUrls && !isSafeExternalUrl(url)) {
      throw new Error(`SSRF blocked: unsafe webhook URL "${url}"`);
    }

    const body = typeof payload === 'string' ? payload : JSON.stringify(payload);
    const signature = this.sign(body, secret, opts.timestamp);
    const signatureHeader = opts.signatureHeader ?? 'X-Djong-Signature';
    const fetchImpl = opts.fetch ?? globalThis.fetch;

    return fetchImpl(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        [signatureHeader]: signature,
        ...(opts.headers || {}),
      },
      body,
    });
  },
};
