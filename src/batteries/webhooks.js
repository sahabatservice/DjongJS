import crypto from 'node:crypto';

/**
 * Zero-dependency Webhook Signer & Verifier (HMAC-SHA256 + replay protection).
 * Useful for Stripe, GitHub, Midtrans, Xendit, and custom webhook integrations.
 *
 * @type {{ sign: (payload: string|object, secret: string, timestamp?: number) => string, verify: (payload: string|object, header: string, secret: string, toleranceSeconds?: number, nowSeconds?: number) => boolean }}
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
   * @param {number} [toleranceSeconds=300] - Maximum allowed clock skew / age in seconds.
   * @param {number} [nowSeconds] - Current Unix timestamp in seconds (injectable for testing).
   * @returns {boolean} `true` if the signature is valid and within the replay tolerance window.
   */
  verify(payload, header, secret, toleranceSeconds = 300, nowSeconds = Math.floor(Date.now() / 1000)) {
    if (!header || typeof header !== 'string') return false;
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
    if (Math.abs(nowSeconds - ts) > toleranceSeconds) return false;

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
};
