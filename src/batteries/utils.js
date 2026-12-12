/**
 * Built-in Standard Utilities for DjongJS (zero lodash/p-retry needed).
 */

/**
 * Slices an array into a paginated response with metadata.
 *
 * @template T
 * @param {T[]} items - Full array of items to paginate.
 * @param {object} [options={}] - Pagination parameters.
 * @param {number} [options.page=1] - 1-based page number.
 * @param {number} [options.limit=20] - Items per page (clamped between 1 and 200).
 * @returns {{ data: T[], meta: { total: number, page: number, limit: number, totalPages: number, hasNext: boolean, hasPrev: boolean } }} Paginated slice and metadata.
 */
export function paginate(items, { page = 1, limit = 20 } = {}) {
  // Clamp page and limit to avoid invalid offsets, zero-division, or oversized slices.
  const safePage = Math.max(1, Number(page) || 1);
  const safeLimit = Math.max(1, Math.min(200, Number(limit) || 20));
  const total = items.length;
  // Ensure totalPages is at least 1 even for an empty dataset.
  const totalPages = Math.max(1, Math.ceil(total / safeLimit));
  const offset = (safePage - 1) * safeLimit;
  const data = items.slice(offset, offset + safeLimit);

  return {
    data,
    meta: {
      total,
      page: safePage,
      limit: safeLimit,
      totalPages,
      hasNext: safePage < totalPages,
      hasPrev: safePage > 1,
    },
  };
}

/**
 * Converts arbitrary text into a lowercase URL-safe slug.
 *
 * @param {string} text - Input string to slugify.
 * @returns {string} ASCII hyphen-separated slug.
 */
export function slugify(text) {
  return String(text)
    // Decompose accented characters and strip combining diacritical marks.
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Retries an async operation with exponential backoff.
 *
 * @template T
 * @param {(attempt: number) => Promise<T>} fn - Async function receiving the 0-based attempt index.
 * @param {object} [options={}] - Retry configuration.
 * @param {number} [options.retries=3] - Maximum number of retry attempts after the initial call.
 * @param {number} [options.delayMs=100] - Base delay before the first retry in milliseconds.
 * @param {number} [options.factor=2] - Exponential backoff multiplier.
 * @returns {Promise<T>} Resolved result of `fn`.
 */
export async function retry(fn, { retries = 3, delayMs = 100, factor = 2 } = {}) {
  let attempt = 0;
  while (true) {
    try {
      return await fn(attempt);
    } catch (err) {
      if (attempt >= retries) throw err;
      await new Promise((r) => setTimeout(r, delayMs * factor ** attempt));
      attempt += 1;
    }
  }
}

/**
 * Returns a shallow copy of an object containing only the specified own properties.
 *
 * @param {object} obj - Source object.
 * @param {string[]} keys - Property names to retain.
 * @returns {object} New object containing only the picked keys.
 */
export function pick(obj, keys) {
  const out = {};
  for (const k of keys) {
    // Use Object.prototype.hasOwnProperty.call to support null-prototype objects and ignore inherited keys.
    if (obj && Object.prototype.hasOwnProperty.call(obj, k)) {
      out[k] = obj[k];
    }
  }
  return out;
}

/**
 * Returns a shallow copy of an object excluding the specified keys.
 *
 * @param {object} obj - Source object.
 * @param {string[]} keys - Property names to omit.
 * @returns {object} New object without the omitted keys.
 */
export function omit(obj, keys) {
  const skip = new Set(keys);
  const out = {};
  for (const [k, v] of Object.entries(obj || {})) {
    if (!skip.has(k)) out[k] = v;
  }
  return out;
}
