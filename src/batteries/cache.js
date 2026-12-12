/**
 * Built-in zero-dependency TTL Cache for DjongJS.
 * Supports optional external distributed store (e.g. Redis) for multi-node scaling.
 */
export class DjongCache {
  /**
   * Creates a cache backed by an in-memory Map or an optional external store adapter.
   *
   * @param {Object|null} [externalStore=null] - Optional store implementing `get`, `set`, and `delete`.
   */
  constructor(externalStore = null) {
    this.store = new Map();
    this.externalStore = externalStore;
  }

  /**
   * Stores a value under `key` with an optional time-to-live in milliseconds.
   *
   * @param {string} key - Cache key.
   * @param {*} value - Value to cache.
   * @param {number} [ttlMs=60000] - Expiration duration in ms; non-positive values never expire.
   * @returns {*} The stored value, or the external store's return value/Promise.
   */
  set(key, value, ttlMs = 60_000) {
    if (this.externalStore) {
      return this.externalStore.set(key, value, ttlMs);
    }
    // Non-positive TTLs disable expiration for the entry.
    const expiresAt = ttlMs > 0 ? Date.now() + ttlMs : Infinity;
    this.store.set(key, { value, expiresAt });
    return value;
  }

  /**
   * Retrieves a cached value by key, evicting it lazily if expired.
   *
   * @param {string} key - Cache key.
   * @returns {*} Cached value if present and unexpired, otherwise `undefined` (or a Promise from externalStore).
   */
  get(key) {
    if (this.externalStore) {
      return this.externalStore.get(key);
    }
    const entry = this.store.get(key);
    if (!entry) return undefined;
    // Lazy eviction avoids background timers while preventing stale reads.
    if (Date.now() > entry.expiresAt) {
      this.store.delete(key);
      return undefined;
    }
    return entry.value;
  }

  /**
   * Checks whether an unexpired entry exists for `key` (in-memory synchronous check).
   *
   * @param {string} key - Cache key.
   * @returns {boolean} True when `get(key)` is not `undefined`.
   */
  has(key) {
    // Note: storing literal `undefined` is treated as a miss; async externalStores return a truthy Promise.
    return this.get(key) !== undefined;
  }

  /**
   * Removes an entry from the cache.
   *
   * @param {string} key - Cache key to delete.
   * @returns {boolean|Promise<*>} True if removed locally, or external store result.
   */
  delete(key) {
    if (this.externalStore) {
      return this.externalStore.delete(key);
    }
    return this.store.delete(key);
  }

  /**
   * Clears all entries from the local in-memory store.
   *
   * @returns {void}
   */
  clear() {
    this.store.clear();
  }

  /**
   * Returns the cached value for `key` or computes, caches, and returns it via `factory`.
   *
   * @param {string} key - Cache key.
   * @param {number} ttlMs - Expiration duration in milliseconds for newly computed values.
   * @param {Function} factory - Sync or async function producing the value on cache miss.
   * @returns {Promise<*>} Cached or freshly computed value.
   */
  async getOrSet(key, ttlMs, factory) {
    // Await handles both synchronous local Map lookups and async externalStore adapters.
    const cached = await this.get(key);
    if (cached !== undefined) return cached;
    const fresh = await factory();
    await this.set(key, fresh, ttlMs);
    return fresh;
  }
}
