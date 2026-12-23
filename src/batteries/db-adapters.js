import { DjongDB } from './db.js';
import { DjongSQLite } from './sqlite.js';

// Registry mapping lowercase URI schemes to user-supplied driver factory functions.
const customDrivers = new Map();

/**
 * Register a driver factory for any database scheme worldwide
 * (e.g. 'postgres', 'mysql', 'mongodb', 'redis', 'mssql', 'oracledb', 'cockroachdb').
 *
 * @param {string} scheme - URI scheme name (case-insensitive).
 * @param {Function} factory - Async or sync factory `(uri, options) => adapter` returning a driver adapter.
 * @returns {void}
 */
export function registerDbDriver(scheme, factory) {
  // Normalize scheme names so URI matching is case-insensitive.
  customDrivers.set(String(scheme).toLowerCase(), factory);
}

/**
 * Returns all built-in and custom-registered database URI schemes.
 *
 * @returns {string[]} Array of supported database scheme names.
 */
export function listRegisteredDrivers() {
  return ['json', 'memory', 'sqlite', 'http+sql', 'https+sql', ...customDrivers.keys()];
}

// Helpful package suggestions shown when a known external scheme has no registered driver.
const DRIVER_HINTS = {
  postgres: 'pg (or postgres)',
  postgresql: 'pg (or postgres)',
  cockroachdb: 'pg',
  mysql: 'mysql2',
  mariadb: 'mysql2',
  mongodb: 'mongodb',
  'mongodb+srv': 'mongodb',
  redis: 'redis (or ioredis)',
  rediss: 'redis (or ioredis)',
  mssql: 'mssql',
  oracledb: 'oracledb',
};

/**
 * Extracts the lowercase URI scheme (before `://`) from a database connection string.
 *
 * @param {string} uri - Database connection URI.
 * @returns {string|null} Lowercase scheme name, or `null` if no `://` separator is present.
 */
function parseScheme(uri) {
  const idx = String(uri).indexOf('://');
  if (idx === -1) return null;
  return uri.slice(0, idx).toLowerCase();
}

/**
 * Connects to any database via URI or custom adapter while keeping DjongJS core zero-dependency.
 *
 * @param {string|Object} uri - Database connection URI (`<scheme>://...`) or a pre-built adapter with `query()`.
 * @param {Object} [options={}] - Driver-specific connection options (e.g., `headers`, `token` for HTTP SQL).
 * @returns {Promise<Object>} Unified database adapter exposing `query`, `exec`, `ping`, and `close`.
 * @throws {Error} When the URI is malformed or no driver is registered for the requested scheme.
 */
export async function connectDatabase(uri, options = {}) {
  // Allow callers to pass an already-instantiated adapter object directly.
  if (uri && typeof uri === 'object' && typeof uri.query === 'function') {
    return uri;
  }

  const scheme = parseScheme(uri);
  if (!scheme) {
    throw new Error(`Invalid database URI "${uri}". Expected "<scheme>://..."`);
  }

  // 1. Built-in Reactive JSON DB
  if (scheme === 'json' || scheme === 'memory') {
    // Empty path after 'json://' defaults to an in-memory store.
    const filePath = scheme === 'memory' ? ':memory:' : uri.slice('json://'.length) || ':memory:';
    const db = new DjongDB(filePath);
    return {
      scheme,
      raw: db,
      collection: (name) => db.collection(name),
      async query(collectionName, predicate) {
        return db.collection(collectionName).find(predicate);
      },
      async exec(collectionName, doc) {
        return db.collection(collectionName).insert(doc);
      },
      async ping() {
        return true;
      },
      async close() {},
    };
  }

  // 2. Built-in Native SQLite (node:sqlite)
  if (scheme === 'sqlite') {
    // Empty path after 'sqlite://' opens an ephemeral in-memory SQLite database.
    const filePath = uri.slice('sqlite://'.length) || ':memory:';
    const sql = new DjongSQLite(filePath);
    return {
      scheme,
      raw: sql,
      migrate: (migrations) => sql.migrate(migrations),
      async query(statement, params = []) {
        return sql.query(statement, params);
      },
      async exec(statement, params = []) {
        return sql.run(statement, params);
      },
      async ping() {
        return sql.get('SELECT 1 AS ok')?.ok === 1;
      },
      async close() {
        sql.close();
      },
    };
  }

  // 3. Built-in Zero-Dependency HTTP SQL Bridge (ClickHouse, Turso/LibSQL HTTP, PostgREST, D1)
  if (scheme === 'http+sql' || scheme === 'https+sql') {
    if (scheme === 'http+sql' && options.allowInsecureHttp !== true) {
      throw new Error('http+sql:// is insecure. Use https+sql://, or set allowInsecureHttp: true explicitly.');
    }
    // Strip '+sql' so fetch receives a standard http:// or https:// endpoint URL.
    const endpoint = uri.replace(/\+sql:\/\//, '://');
    const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
    if (options.token) headers.Authorization = `Bearer ${options.token}`;

    return {
      scheme,
      endpoint,
      async query(statement, params = []) {
        const res = await fetch(endpoint, {
          method: 'POST',
          headers,
          body: JSON.stringify({ query: statement, params }),
        });
        if (!res.ok) throw new Error(`HTTP SQL error (${res.status}): ${await res.text()}`);
        return res.json();
      },
      async exec(statement, params = []) {
        return this.query(statement, params);
      },
      async ping() {
        const res = await fetch(endpoint, { method: 'HEAD', headers }).catch(() => null);
        return Boolean(res && res.ok);
      },
      async close() {},
    };
  }

  // 4. Registered custom/external driver (Postgres, MySQL, MongoDB, Redis, MSSQL, Oracle, etc.)
  const factory = customDrivers.get(scheme);
  if (factory) {
    const adapter = await factory(uri, options);
    // Provide default no-op lifecycle hooks unless the custom adapter defines its own.
    return {
      scheme,
      ping: async () => true,
      close: async () => {},
      ...adapter,
    };
  }

  const pkgHint = DRIVER_HINTS[scheme] || `a driver for "${scheme}"`;
  throw new Error(
    `No driver registered for "${scheme}://". Install ${pkgHint} and register it via registerDbDriver('${scheme}', factory).`
  );
}
