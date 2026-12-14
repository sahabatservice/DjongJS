import crypto from 'node:crypto';

/**
 * Zero-dependency authentication & signed session helper for DjongJS.
 * Uses Node's native crypto (scrypt + HMAC-SHA256) with timing-safe comparison.
 */
export class DjongAuth {
  /**
   * Initializes the auth helper with a signing secret.
   *
   * @param {string} [secret=process.env.DJONG_SECRET] - HMAC secret used to sign and verify tokens.
   */
  constructor(secret = process.env.DJONG_SECRET) {
    if (!secret) {
      if (process.env.DJONG_ENV === 'production' || process.env.NODE_ENV === 'production') {
        console.warn('[DjongJS Security] DJONG_SECRET is not set in production; sessions will reset on restart.');
      }
      // Fall back to an ephemeral cryptographic secret rather than a hardcoded default.
      this.secret = crypto.randomBytes(32).toString('hex');
    } else {
      this.secret = secret;
    }
  }

  /**
   * Hashes a plaintext password using scrypt with a unique random 16-byte salt.
   *
   * @param {string} password - Plaintext password to hash.
   * @returns {string} Salted hash formatted as `<saltHex>:<derivedKeyHex>`.
   */
  hashPassword(password) {
    const salt = crypto.randomBytes(16).toString('hex');
    const derived = crypto.scryptSync(password, salt, 64).toString('hex');
    return `${salt}:${derived}`;
  }

  /**
   * Verifies a plaintext password against a stored `salt:hash` string.
   *
   * @param {string} password - Candidate plaintext password.
   * @param {string} storedHash - Stored hash previously created by `hashPassword()`.
   * @returns {boolean} True when the password matches the stored hash.
   */
  verifyPassword(password, storedHash) {
    const [salt, keyHex] = String(storedHash).split(':');
    if (!salt || !keyHex) return false;
    const keyBuf = Buffer.from(keyHex, 'hex');
    const derived = crypto.scryptSync(password, salt, 64);
    // timingSafeEqual throws if buffer lengths differ, so check length first.
    if (keyBuf.length !== derived.length) return false;
    return crypto.timingSafeEqual(keyBuf, derived);
  }

  /**
   * Creates an HMAC-SHA256 signed token with an expiration timestamp.
   *
   * @param {Object} payload - Serializable claims to embed in the token.
   * @param {number} [ttlSeconds=86400] - Token lifetime in seconds from now.
   * @returns {string} Signed token formatted as `<base64urlBody>.<base64urlSig>`.
   */
  signToken(payload, ttlSeconds = 60 * 60 * 24) {
    const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
    const body = Buffer.from(JSON.stringify({ ...payload, exp })).toString('base64url');
    const sig = crypto
      .createHmac('sha256', this.secret)
      .update(body)
      .digest('base64url');
    return `${body}.${sig}`;
  }

  /**
   * Verifies a signed token's HMAC signature and expiration timestamp.
   *
   * @param {string} token - Signed token string to validate.
   * @returns {Object|null} Decoded payload object if valid and unexpired, otherwise `null`.
   */
  verifyToken(token) {
    if (!token || typeof token !== 'string') return null;
    const [body, sig] = token.split('.');
    if (!body || !sig) return null;

    const expected = crypto
      .createHmac('sha256', this.secret)
      .update(body)
      .digest('base64url');

    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expected);
    // Verify signature in constant time before decoding untrusted payload JSON.
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }

    try {
      const data = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
      if (data.exp && data.exp < Math.floor(Date.now() / 1000)) return null;
      return data;
    } catch {
      return null;
    }
  }

  /**
   * Parses the `Cookie` header from an incoming HTTP request into a key-value map.
   *
   * @param {Object} req - Incoming request object with optional `headers.cookie`.
   * @returns {Record<string, string>} Decoded cookie name-value pairs.
   */
  parseCookies(req) {
    const header = req.headers?.cookie || '';
    const cookies = {};
    for (const part of header.split(';')) {
      // Split only on the first '=' so cookie values containing '=' remain intact.
      const idx = part.indexOf('=');
      if (idx === -1) continue;
      const key = part.slice(0, idx).trim();
      const val = part.slice(idx + 1).trim();
      try {
        cookies[key] = decodeURIComponent(val);
      } catch {
        // Keep raw value if percent-encoding is malformed so bad cookies never trigger 500 errors.
        cookies[key] = val;
      }
    }
    return cookies;
  }

  /**
   * Builds a `Set-Cookie` header string containing a signed session token.
   *
   * @param {string} name - Cookie name.
   * @param {Object} payload - Session payload to sign into the cookie value.
   * @param {Object} [opts={}] - Cookie options.
   * @param {number} [opts.maxAge=86400] - Cookie max age and token TTL in seconds.
   * @param {boolean} [opts.secure] - Whether to append the `Secure` attribute.
   * @returns {string} Formatted `Set-Cookie` header string.
   */
  sessionCookie(name, payload, opts = {}) {
    const token = this.signToken(payload, opts.maxAge ?? 86400);
    const isProduction = process.env.DJONG_ENV === 'production' || process.env.NODE_ENV === 'production';
    const secure = opts.secure ?? isProduction;
    // HttpOnly blocks client-side script access; SameSite=Lax mitigates CSRF on cross-site subrequests.
    const parts = [
      `${name}=${encodeURIComponent(token)}`,
      'Path=/',
      'HttpOnly',
      'SameSite=Lax',
      `Max-Age=${opts.maxAge ?? 86400}`,
    ];
    if (secure) parts.push('Secure');
    return parts.join('; ');
  }
}
