import crypto from 'node:crypto';

/**
 * Creates a brute-force login lockout tracker with configurable attempt threshold and lockout window.
 *
 * @param {object} [options={}] - Lockout configuration.
 * @param {number} [options.maxAttempts=5] - Maximum consecutive failed logins before lockout.
 * @param {number} [options.lockoutMs=900000] - Lockout duration in milliseconds (default 15 minutes).
 * @param {() => number} [options.now=Date.now] - Clock function returning current timestamp in ms.
 * @returns {{ recordFailedLogin: (key: string) => { attempts: number, locked: boolean, remainingAttempts: number, retryAfterMs: number }, isLockedOut: (key: string) => boolean, resetLoginAttempts: (key: string) => void }} Login guard API.
 */
export function createLoginGuard(options = {}) {
  const maxAttempts = options.maxAttempts ?? 5;
  const lockoutMs = options.lockoutMs ?? 15 * 60 * 1000;
  const nowFn = options.now ?? Date.now;
  const attempts = new Map();

  function getActiveRecord(key, now) {
    const record = attempts.get(key);
    if (!record) return null;
    if (record.lockedUntil && now >= record.lockedUntil) {
      attempts.delete(key);
      return null;
    }
    return record;
  }

  return {
    /**
     * Records a failed login attempt for the given identifier (e.g., email, username, or IP)
     * and locks it out once `maxAttempts` is reached.
     *
     * @param {string} key - Account or client identifier.
     * @returns {{ attempts: number, locked: boolean, remainingAttempts: number, retryAfterMs: number }} Current lockout state.
     */
    recordFailedLogin(key) {
      const k = String(key);
      const now = nowFn();
      let record = getActiveRecord(k, now);
      if (!record) {
        record = { count: 0, lockedUntil: 0 };
        attempts.set(k, record);
      }

      record.count += 1;
      if (record.count >= maxAttempts && (!record.lockedUntil || now >= record.lockedUntil)) {
        record.lockedUntil = now + lockoutMs;
      }

      const locked = Boolean(record.lockedUntil && now < record.lockedUntil);
      return {
        attempts: record.count,
        locked,
        remainingAttempts: Math.max(0, maxAttempts - record.count),
        retryAfterMs: locked ? Math.max(0, record.lockedUntil - now) : 0,
      };
    },

    /**
     * Returns whether the identifier is currently locked out.
     *
     * @param {string} key - Account or client identifier.
     * @returns {boolean} `true` if locked out and the lockout window has not elapsed.
     */
    isLockedOut(key) {
      const now = nowFn();
      const record = getActiveRecord(String(key), now);
      return Boolean(record && record.lockedUntil && now < record.lockedUntil);
    },

    /**
     * Clears all recorded failed login attempts and any active lockout for the identifier.
     *
     * @param {string} key - Account or client identifier.
     */
    resetLoginAttempts(key) {
      attempts.delete(String(key));
    },
  };
}

/**
 * Zero-dependency authentication & signed session helper for DjongJS.
 * Uses Node's native crypto (scrypt + HMAC-SHA256) with timing-safe comparison,
 * token revocation (`jti`), and brute-force login lockout protection.
 */
export class DjongAuth {
  /**
   * Initializes the auth helper with a signing secret and optional brute-force guard settings.
   *
   * @param {string} [secret=process.env.DJONG_SECRET] - HMAC secret used to sign and verify tokens.
   * @param {object} [options={}] - Optional auth configuration.
   * @param {number} [options.maxAttempts=5] - Failed login attempts before lockout.
   * @param {number} [options.lockoutMs=900000] - Lockout duration in milliseconds (default 15 minutes).
   */
  constructor(secret = process.env.DJONG_SECRET, options = {}) {
    if (!secret) {
      if (process.env.DJONG_ENV === 'production' || process.env.NODE_ENV === 'production') {
        console.warn('[DjongJS Security] DJONG_SECRET is not set in production; sessions will reset on restart.');
      }
      // Fall back to an ephemeral cryptographic secret rather than a hardcoded default.
      this.secret = crypto.randomBytes(32).toString('hex');
    } else {
      this.secret = secret;
    }
    this._revoked = new Map();
    this._loginGuard = createLoginGuard({
      maxAttempts: options.maxAttempts,
      lockoutMs: options.lockoutMs,
      now: options.now,
    });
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
   * Creates an HMAC-SHA256 signed token with a unique `jti` claim and expiration timestamp.
   *
   * @param {Object} payload - Serializable claims to embed in the token.
   * @param {number} [ttlSeconds=86400] - Token lifetime in seconds from now.
   * @returns {string} Signed token formatted as `<base64urlBody>.<base64urlSig>`.
   */
  signToken(payload, ttlSeconds = 60 * 60 * 24) {
    const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
    const jti = payload?.jti || crypto.randomUUID();
    const body = Buffer.from(JSON.stringify({ ...payload, jti, exp })).toString('base64url');
    const sig = crypto
      .createHmac('sha256', this.secret)
      .update(body)
      .digest('base64url');
    return `${body}.${sig}`;
  }

  /**
   * Revokes a signed token or raw `jti` identifier so subsequent `verifyToken()` calls reject it.
   *
   * @param {string} tokenOrJti - Full signed token string (`<body>.<sig>`) or raw `jti` claim.
   * @returns {boolean} `true` if a token or `jti` was recorded as revoked.
   */
  revokeToken(tokenOrJti) {
    if (!tokenOrJti || typeof tokenOrJti !== 'string') return false;

    // Opportunistically prune already-expired revocations to keep memory bounded.
    const nowSec = Math.floor(Date.now() / 1000);
    if (this._revoked.size > 1000) {
      for (const [id, exp] of this._revoked.entries()) {
        if (exp !== Infinity && exp < nowSec) {
          this._revoked.delete(id);
        }
      }
    }

    if (tokenOrJti.includes('.')) {
      const [body] = tokenOrJti.split('.');
      if (!body) return false;
      try {
        const data = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
        if (data && typeof data.jti === 'string' && data.jti) {
          const exp = typeof data.exp === 'number' ? data.exp : Infinity;
          this._revoked.set(data.jti, exp);
          return true;
        }
      } catch {
        return false;
      }
      return false;
    }

    this._revoked.set(tokenOrJti, Infinity);
    return true;
  }

  /**
   * Checks whether a `jti` claim has been revoked.
   *
   * @param {string} jti - Token ID (`jti`) claim.
   * @returns {boolean} `true` if the token ID is currently revoked.
   */
  isRevoked(jti) {
    if (!jti || typeof jti !== 'string') return false;
    if (!this._revoked.has(jti)) return false;
    const exp = this._revoked.get(jti);
    if (exp !== Infinity && exp < Math.floor(Date.now() / 1000)) {
      this._revoked.delete(jti);
      return false;
    }
    return true;
  }

  /**
   * Verifies a signed token's HMAC signature, expiration timestamp, and revocation status.
   *
   * @param {string} token - Signed token string to validate.
   * @returns {Object|null} Decoded payload object if valid, unexpired, and not revoked; otherwise `null`.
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
      if (data.jti && this.isRevoked(data.jti)) return null;
      return data;
    } catch {
      return null;
    }
  }

  /**
   * Records a failed login attempt for the given key (e.g., email or IP).
   *
   * @param {string} key - Account or client identifier.
   * @returns {{ attempts: number, locked: boolean, remainingAttempts: number, retryAfterMs: number }} Current lockout state.
   */
  recordFailedLogin(key) {
    return this._loginGuard.recordFailedLogin(key);
  }

  /**
   * Checks whether the given key is currently locked out due to repeated failed logins.
   *
   * @param {string} key - Account or client identifier.
   * @returns {boolean} `true` when locked out.
   */
  isLockedOut(key) {
    return this._loginGuard.isLockedOut(key);
  }

  /**
   * Resets failed login attempt tracking and clears any lockout for the given key.
   *
   * @param {string} key - Account or client identifier.
   */
  resetLoginAttempts(key) {
    this._loginGuard.resetLoginAttempts(key);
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
      if (!key || key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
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
