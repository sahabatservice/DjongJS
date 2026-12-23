import crypto from 'node:crypto';

// RFC 4648 Base32 alphabet used for TOTP shared secrets.
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

/**
 * Encodes a byte buffer into an unpadded RFC 4648 Base32 string.
 *
 * @param {Buffer|Uint8Array} buf - Raw bytes to encode.
 * @returns {string} Uppercase Base32-encoded string without `=` padding.
 */
function base32Encode(buf) {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    // Emit one 5-bit Base32 symbol whenever at least 5 bits are buffered.
    while (bits >= 5) {
      out += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  // Pad remaining trailing bits on the right with zeros to form the final 5-bit group.
  if (bits > 0) {
    out += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return out;
}

/**
 * Decodes an RFC 4648 Base32 string into raw bytes, ignoring whitespace and trailing `=` padding.
 *
 * @param {string} str - Base32-encoded string.
 * @returns {Buffer} Decoded byte buffer.
 * @throws {Error} When the input contains an invalid Base32 character.
 */
function base32Decode(str) {
  // Normalize case and strip standard '=' padding and user-entered spaces.
  const clean = String(str).toUpperCase().replace(/=+$/, '').replace(/\s+/g, '');
  let bits = 0;
  let value = 0;
  const bytes = [];
  for (const ch of clean) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx === -1) throw new Error(`Invalid Base32 character "${ch}"`);
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

/**
 * Derives a fixed 32-byte (256-bit) AES key from an arbitrary secret via SHA-256.
 *
 * @param {string} secret - Shared secret string.
 * @returns {Buffer} 32-byte key buffer.
 */
function deriveKey(secret) {
  // Hash arbitrary-length secret into a fixed 32-byte key required by AES-256.
  return crypto.createHash('sha256').update(String(secret)).digest();
}

/**
 * Zero-dependency Advanced Cryptography for DjongJS:
 * - AES-256-GCM authenticated encryption
 * - RFC 6238 TOTP 2FA (Google Authenticator / Authy compatible)
 */
export const DjongCrypto = {
  /**
   * Encrypts a UTF-8 plaintext string using AES-256-GCM with a random 96-bit IV.
   *
   * @param {string} plaintext - Plaintext data to encrypt.
   * @param {string} secret - Shared secret used to derive the 256-bit encryption key.
   * @returns {string} Dot-delimited token formatted as `<ivBase64Url>.<tagBase64Url>.<ciphertextBase64Url>`.
   */
  encrypt(plaintext, secret) {
    const key = deriveKey(secret);
    // 12-byte (96-bit) random nonce is the standard IV length for AES-GCM; never reuse with the same key.
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const enc = Buffer.concat([cipher.update(String(plaintext), 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return `${iv.toString('base64url')}.${tag.toString('base64url')}.${enc.toString('base64url')}`;
  },

  /**
   * Decrypts and authenticates an AES-256-GCM token produced by `encrypt()`.
   *
   * @param {string} token - Encrypted `<iv>.<tag>.<ciphertext>` token.
   * @param {string} secret - Shared secret used to derive the decryption key.
   * @returns {string} Decrypted UTF-8 plaintext.
   * @throws {Error} When the token format is invalid or GCM authentication fails.
   */
  decrypt(token, secret) {
    const [ivB64, tagB64, dataB64] = String(token).split('.');
    if (!ivB64 || !tagB64 || !dataB64) {
      throw new Error('Invalid encrypted payload format');
    }
    const key = deriveKey(secret);
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivB64, 'base64url'));
    // Set GCM auth tag before final() so tampered ciphertexts throw on authentication failure.
    decipher.setAuthTag(Buffer.from(tagB64, 'base64url'));
    const dec = Buffer.concat([
      decipher.update(Buffer.from(dataB64, 'base64url')),
      decipher.final(),
    ]);
    return dec.toString('utf8');
  },

  /**
   * Generates a Base32-encoded random secret for TOTP enrollment.
   *
   * @param {number} [bytes=20] - Number of random bytes (20 bytes = 160-bit RFC 4226 default).
   * @returns {string} Base32-encoded secret string.
   */
  generateTotpSecret(bytes = 20) {
    return base32Encode(crypto.randomBytes(bytes));
  },

  /**
   * Computes an RFC 6238 TOTP code for a given Base32 secret and timestamp.
   *
   * @param {string} secret - Base32-encoded TOTP secret.
   * @param {number} [timestampMs=Date.now()] - Unix timestamp in milliseconds.
   * @param {number} [stepSeconds=30] - Time-step duration in seconds.
   * @param {number} [digits=6] - Number of decimal digits in the generated code.
   * @returns {string} Zero-padded numeric TOTP code.
   */
  generateTotp(secret, timestampMs = Date.now(), stepSeconds = 30, digits = 6) {
    const counter = Math.floor(timestampMs / 1000 / stepSeconds);
    const counterBuf = Buffer.alloc(8);
    counterBuf.writeBigUInt64BE(BigInt(counter));
    const key = base32Decode(secret);
    const hmac = crypto.createHmac('sha1', key).update(counterBuf).digest();
    // RFC 4226 dynamic truncation: low nibble picks offset, 0x7f masks the sign bit to yield a 31-bit integer.
    const offset = hmac[hmac.length - 1] & 0x0f;
    const code =
      ((hmac[offset] & 0x7f) << 24) |
      ((hmac[offset + 1] & 0xff) << 16) |
      ((hmac[offset + 2] & 0xff) << 8) |
      (hmac[offset + 3] & 0xff);
    return String(code % 10 ** digits).padStart(digits, '0');
  },

  /**
   * Verifies a user-supplied TOTP code within a configurable time-step drift window.
   *
   * @param {string} secret - Base32-encoded TOTP secret.
   * @param {string|number} code - Candidate TOTP code entered by the user.
   * @param {number} [window=1] - Allowed step offset in both past and future directions (30s per step).
   * @param {number} [timestampMs=Date.now()] - Reference Unix timestamp in milliseconds.
   * @returns {boolean} True if the code matches any valid time step within the window.
   */
  verifyTotp(secret, code, window = 1, timestampMs = Date.now()) {
    const clean = String(code).trim();
    // Check adjacent time steps to tolerate minor client/server clock skew.
    for (let w = -window; w <= window; w++) {
      const expected = this.generateTotp(secret, timestampMs + w * 30_000);
      if (
        clean.length === expected.length &&
        crypto.timingSafeEqual(Buffer.from(clean), Buffer.from(expected))
      ) {
        return true;
      }
    }
    return false;
  },
};
