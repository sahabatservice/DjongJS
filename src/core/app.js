import http from 'node:http';
import net from 'node:net';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
import { Router } from './router.js';
import { loadFileRoutes } from './file-router.js';
import { generateTypeDefs, renderApiDocs } from './codegen.js';
import { renderStudio } from './studio.js';
import { handleMcpRequest, renderLlmsTxt } from './mcp.js';
import { DjongDB } from '../batteries/db.js';
import { DjongSQLite } from '../batteries/sqlite.js';
import { connectDatabase } from '../batteries/db-adapters.js';
import { LiveHub } from '../batteries/live.js';
import { DjongAuth } from '../batteries/auth.js';
import { DjongJobs } from '../batteries/jobs.js';
import { DjongAI } from '../batteries/ai.js';
import { DjongI18n } from '../batteries/i18n.js';
import { DjongCache } from '../batteries/cache.js';
import { serveStatic } from '../batteries/static.js';
import { secureHeaders } from '../batteries/security.js';
import { DjongWS } from '../batteries/ws.js';
import { parseBodyByContentType } from '../batteries/upload.js';
import { applyDefaultPlugins } from '../plugins/defaults.js';
import { renderPage } from '../ui/ssr.js';
import { DJONG_PLUGIN_CONTRACT_VERSION, definePlugin, satisfiesDjongVersion } from '../plugins/contract.js';

export const DJONG_VERSION = '0.3.1';

/**
 * Performs a short TCP probe to check whether a port is already accepting connections on a host.
 *
 * @param {number} port - TCP port number to probe.
 * @param {string} host - Hostname or IP address to connect to.
 * @returns {Promise<boolean>} `true` if a listener accepted the connection, otherwise `false`.
 */
function isPortTakenOnHost(port, host) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ port, host });
    // Fail fast so port scanning does not noticeably delay server startup.
    socket.setTimeout(80);
    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.once('timeout', () => {
      socket.destroy();
      resolve(false);
    });
    socket.once('error', () => {
      socket.destroy();
      resolve(false);
    });
  });
}

/**
 * Checks whether a port is already in use on the target host (including IPv6 loopback for localhost).
 *
 * @param {number} port - Desired TCP port (`0` always returns `false` for ephemeral OS allocation).
 * @param {string} host - Target bind host.
 * @returns {Promise<boolean>} `true` if the port appears occupied.
 */
async function isPortBusy(port, host) {
  // Port 0 requests an OS-assigned ephemeral port, so no conflict check is needed.
  if (port === 0) return false;
  if (await isPortTakenOnHost(port, host)) return true;
  // Localhost may be bound on IPv6 (::1) while IPv4 (127.0.0.1) appears free.
  if (host === '127.0.0.1' || host === 'localhost') {
    if (await isPortTakenOnHost(port, '::1')) return true;
  }
  return false;
}
const CLIENT_JS_PATH = path.resolve(__dirname, '../ui/client.js');
const FAVICON_SVG_PATH = path.resolve(__dirname, '../../assets/favicon.svg');
let cachedClientJs = null;
let cachedClientJsGzip = null;
let cachedFavicon = null;

/**
 * Lazily loads and caches the built-in SVG favicon in memory to avoid repeated disk reads.
 *
 * @returns {Buffer|null} Cached SVG buffer, or `null` if the favicon asset does not exist.
 */
function getFavicon() {
  if (!cachedFavicon && fs.existsSync(FAVICON_SVG_PATH)) {
    cachedFavicon = fs.readFileSync(FAVICON_SVG_PATH);
  }
  return cachedFavicon;
}

/**
 * Lazily reads, strips source comments, and pre-compresses the client runtime bundle once for fast serving.
 *
 * @returns {{ raw: Buffer, gzip: Buffer }} Uncompressed and gzip-compressed client runtime buffers.
 */
function getClientBundle() {
  if (!cachedClientJs) {
    const src = fs.readFileSync(CLIENT_JS_PATH, 'utf8');
    const stripped = src
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/^\s*\/\/.*$/gm, '')
      .replace(/\n{2,}/g, '\n')
      .trim();
    cachedClientJs = Buffer.from(stripped, 'utf8');
    cachedClientJsGzip = zlib.gzipSync(cachedClientJs, { level: 9 });
  }
  return { raw: cachedClientJs, gzip: cachedClientJsGzip };
}

// Property names stripped from untrusted JSON objects to prevent prototype pollution.
const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/**
 * Recursively strips prototype-pollution keys (`__proto__`, `constructor`, `prototype`)
 * from parsed JSON values before exposing them to application code.
 *
 * @param {*} value - Parsed JSON value to sanitize.
 * @returns {*} A sanitized clone of objects/arrays, or the original primitive value.
 */
export function sanitizeJson(value) {
  if (Array.isArray(value)) {
    return value.map(sanitizeJson);
  }
  if (value && typeof value === 'object') {
    const clean = {};
    for (const [k, v] of Object.entries(value)) {
      if (DANGEROUS_KEYS.has(k)) continue;
      clean[k] = sanitizeJson(v);
    }
    return clean;
  }
  return value;
}

/**
 * Streams and parses a JSON HTTP request body while enforcing a maximum byte limit and prototype-pollution sanitization.
 *
 * @param {import('node:http').IncomingMessage} req - Incoming HTTP request stream.
 * @param {number} [maxBytes=1048576] - Maximum allowed payload size in bytes.
 * @returns {Promise<any>} Sanitized parsed JSON value, or `{}` if the body is empty.
 */
async function readJsonBody(req, maxBytes = 1024 * 1024) {
  const chunks = [];
  let totalBytes = 0;
  for await (const chunk of req) {
    totalBytes += chunk.length;
    if (totalBytes > maxBytes) {
      throw Object.assign(new Error(`Payload exceeds limit of ${maxBytes} bytes`), {
        statusCode: 413,
      });
    }
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  // Treat an empty payload as an empty object so body-optional endpoints do not fail parsing.
  if (!raw) return {};
  try {
    return sanitizeJson(JSON.parse(raw));
  } catch {
    throw Object.assign(new Error('Invalid JSON body'), { statusCode: 400 });
  }
}

/**
 * Core DjongJS application container managing routing, middlewares, RPC actions,
 * plugins, databases, realtime channels, and HTTP/Fetch request lifecycles.
 */
export class DjongApp {
  /**
   * Creates a new DjongJS application instance.
   *
   * @param {object} [options={}] - Application configuration options.
   */
  constructor(options = {}) {
    this.name = options.name ?? 'DjongJS App';
    this.version = DJONG_VERSION;
    this.maxBodyBytes = options.maxBodyBytes ?? 1024 * 1024;
    this.maxUploadBytes = options.maxUploadBytes ?? 10 * 1024 * 1024;
    this._options = options;
    this.router = new Router();
    this.actions = new Map();
    this.middlewares = [];
    this._db = null;
    this._sql = options.sqlitePath ? new DjongSQLite(options.sqlitePath) : null;
    this._dbs = null;
    this._live = null;
    this._ws = null;
    this._auth = null;
    this._jobs = null;
    this._ai = null;
    this._i18n = null;
    this._cache = null;
    this.plugins = [];
    this.pluginRegistry = new Map();
    this._activePlugin = null;
    this._errorHandler = null;
    this._mcpOptions = null;
    this.server = null;
    this._startedAt = Date.now();
    // Apply baseline security headers by default unless explicitly disabled.
    if (options.autoSecurity !== false) {
      this.use(secureHeaders());
    }
  }

  /**
   * Enables the built-in Model Context Protocol (MCP) HTTP endpoint (`/__djong/mcp`).
   *
   * @param {object} [options={}] - MCP configuration options such as `authToken`.
   * @returns {DjongApp} The app instance for chaining.
   */
  enableMcp(options = {}) {
    this._mcpOptions = options;
    return this;
  }

  /**
   * Registers a custom global error handler invoked when route or middleware execution throws.
   *
   * @param {Function} fn - Error handler receiving `(err, ctx)`.
   * @returns {DjongApp} The app instance for chaining.
   */
  onError(fn) {
    this._errorHandler = fn;
    return this;
  }

  /**
   * Lazily initializes and returns the default document/key-value database instance.
   *
   * @returns {DjongDB} The primary DjongDB instance.
   */
  get db() {
    if (!this._db) this._db = new DjongDB(this._options.dbPath ?? ':memory:');
    return this._db;
  }

  /**
   * Returns the configured SQLite database wrapper, or `null` if `sqlitePath` was not set.
   *
   * @returns {DjongSQLite|null} The SQLite instance or null.
   */
  get sql() {
    return this._sql;
  }

  /**
   * Lazily initializes and returns the map of named database connections registered via `connectDb`.
   *
   * @returns {Map<string, object>} Map of named database adapters.
   */
  get dbs() {
    if (!this._dbs) this._dbs = new Map();
    return this._dbs;
  }

  /**
   * Lazily initializes and returns the Server-Sent Events (SSE) realtime broadcast hub.
   *
   * @returns {LiveHub} The SSE LiveHub instance.
   */
  get live() {
    if (!this._live) {
      this._live = new LiveHub({
        authorize: this._options.liveAuthorize,
        allowedOrigins: this._options.allowedOrigins,
      });
    }
    return this._live;
  }

  /**
   * Lazily initializes and returns the WebSocket hub used for upgrade handling.
   *
   * @returns {DjongWS} The DjongWS hub instance.
   */
  get wsHub() {
    if (!this._ws) {
      this._ws = new DjongWS({
        allowedOrigins: this._options.allowedOrigins,
        authorize: this._options.wsAuthorize,
      });
    }
    return this._ws;
  }

  /**
   * Registers a WebSocket route handler for the given URL pattern.
   *
   * @param {string} pattern - Route path pattern.
   * @param {Function} handler - WebSocket connection handler.
   * @returns {DjongApp} The app instance for chaining.
   */
  ws(pattern, handler, options = {}) {
    this.wsHub.register(pattern, handler, options);
    return this;
  }

  /**
   * Lazily initializes and returns the authentication helper bound to the app secret.
   *
   * @returns {DjongAuth} The DjongAuth instance.
   */
  get auth() {
    if (!this._auth) this._auth = new DjongAuth(this._options.secret);
    return this._auth;
  }

  /**
   * Lazily initializes and returns the background job queue and cron scheduler.
   *
   * @returns {DjongJobs} The DjongJobs instance.
   */
  get jobs() {
    if (!this._jobs) this._jobs = new DjongJobs();
    return this._jobs;
  }

  /**
   * Alias for `app.jobs` exposing the background job queue interface.
   *
   * @returns {DjongJobs} The DjongJobs instance.
   */
  get queue() {
    return this.jobs;
  }

  /**
   * Alias for `app.jobs` exposing the cron scheduling interface.
   *
   * @returns {DjongJobs} The DjongJobs instance.
   */
  get cron() {
    return this.jobs;
  }

  /**
   * Lazily initializes and returns the AI integration helper.
   *
   * @returns {DjongAI} The DjongAI instance.
   */
  get ai() {
    if (!this._ai) this._ai = new DjongAI(this._options.ai);
    return this._ai;
  }

  /**
   * Lazily initializes and returns the internationalization helper.
   *
   * @returns {DjongI18n} The DjongI18n instance.
   */
  get i18n() {
    if (!this._i18n) this._i18n = new DjongI18n(this._options.i18n);
    return this._i18n;
  }

  /**
   * Lazily initializes and returns the in-memory cache store.
   *
   * @returns {DjongCache} The DjongCache instance.
   */
  get cache() {
    if (!this._cache) this._cache = new DjongCache();
    return this._cache;
  }

  /**
   * Registers a reusable DjongJS plugin (supports setup return teardown or def.teardown).
   *
   * @param {Function|object} pluginDef - Plugin setup function or `{ name, setup, teardown, builtIn }` object.
   * @param {object} [options={}] - Options forwarded to the plugin setup function.
   * @returns {Promise<DjongApp>} The app instance for chaining.
   */
  async plugin(pluginDef, options = {}) {
    if (pluginDef && typeof pluginDef === 'object' && !pluginDef.contractVersion && pluginDef.name) {
      pluginDef = definePlugin(pluginDef);
    }

    const isObj = pluginDef && typeof pluginDef === 'object';
    const name = isObj ? pluginDef.name : pluginDef?.name || `plugin-${this.plugins.length + 1}`;
    const setup = isObj ? pluginDef.setup : pluginDef;

    if (typeof setup !== 'function') {
      throw new Error(`Invalid plugin "${name}": expected a function or { name, setup() }`);
    }
    const compatibility = isObj ? (pluginDef.compatibility ?? '*') : '*';
    try {
      if (!satisfiesDjongVersion(this.version, compatibility)) {
        throw new Error(
          `Plugin "${name}" requires DjongJS ${compatibility}, but this app uses ${this.version}`
        );
      }
    } catch (err) {
      throw err;
    }
    // Skip duplicate registration so plugin installation stays idempotent.
    if (this.pluginRegistry.has(name)) {
      return this;
    }

    const entry = {
      name,
      enabled: true,
      builtIn: Boolean(isObj && pluginDef.builtIn),
      contractVersion: isObj ? (pluginDef.contractVersion ?? null) : null,
      compatibility,
      teardown: isObj && typeof pluginDef.teardown === 'function' ? pluginDef.teardown : null,
    };
    this.pluginRegistry.set(name, entry);
    this.plugins.push(name);

    // Track the active plugin so routes, actions, and middlewares registered inside setup() are tagged for toggle/unplug.
    const prevPlugin = this._activePlugin;
    this._activePlugin = entry;
    try {
      const result = await setup(this, options);
      if (typeof result === 'function') {
        entry.teardown = result;
      }
    } catch (err) {
      // Roll back registry state on failed setup so partial registrations do not linger.
      this.middlewares = this.middlewares.filter((mw) => mw._pluginName !== name);
      this.router.routes = this.router.routes.filter((r) => r._pluginName !== name);
      for (const [actionName, actionEntry] of this.actions.entries()) {
        if (actionEntry._pluginName === name) this.actions.delete(actionName);
      }
      if (typeof entry.teardown === 'function') {
        try {
          await entry.teardown(this);
        } catch {
          // Preserve the setup error as the primary failure.
        }
      }
      this.pluginRegistry.delete(name);
      this.plugins = this.plugins.filter((p) => p !== name);
      throw err;
    } finally {
      this._activePlugin = prevPlugin;
    }
    return this;
  }

  /**
   * Detaches (unplugs) a plugin cleanly: runs teardown and removes its routes, actions, and middlewares.
   *
   * @param {string} name - Registered plugin name.
   * @returns {Promise<boolean>} True if the plugin existed and was removed, false otherwise.
   */
  async unplug(name) {
    const entry = this.pluginRegistry.get(name);
    if (!entry) return false;

    if (typeof entry.teardown === 'function') {
      await entry.teardown(this);
    }

    this.middlewares = this.middlewares.filter((mw) => mw._pluginName !== name);
    this.router.routes = this.router.routes.filter((r) => r._pluginName !== name);
    for (const [actionName, actionEntry] of this.actions.entries()) {
      if (actionEntry._pluginName === name) {
        this.actions.delete(actionName);
      }
    }

    this.pluginRegistry.delete(name);
    this.plugins = this.plugins.filter((p) => p !== name);
    return true;
  }

  /**
   * Enables a registered plugin so its middlewares, routes, and actions execute.
   *
   * @param {string} name - Registered plugin name.
   * @returns {boolean} True if found, false otherwise.
   */
  enablePlugin(name) {
    const entry = this.pluginRegistry.get(name);
    if (!entry) return false;
    entry.enabled = true;
    return true;
  }

  /**
   * Disables a registered plugin without removing its registrations.
   *
   * @param {string} name - Registered plugin name.
   * @returns {boolean} True if found, false otherwise.
   */
  disablePlugin(name) {
    const entry = this.pluginRegistry.get(name);
    if (!entry) return false;
    entry.enabled = false;
    return true;
  }

  /**
   * Returns metadata for all currently registered plugins.
   *
   * @returns {Array<{name: string, enabled: boolean, builtIn: boolean}>} Plugin status summaries.
   */
  listPlugins() {
    return [...this.pluginRegistry.values()].map((p) => ({
      name: p.name,
      enabled: p.enabled,
      builtIn: p.builtIn,
      contractVersion: p.contractVersion,
      compatibility: p.compatibility,
    }));
  }

  /**
   * Installs the default set of built-in DjongJS plugins.
   *
   * @param {object} [options={}] - Options passed to `applyDefaultPlugins`.
   * @returns {Promise<*>} Result from applying default plugins.
   */
  async useDefaults(options = {}) {
    return applyDefaultPlugins(this, options);
  }

  /**
   * Generates TypeScript declaration definitions for registered routes and actions.
   *
   * @returns {string} Generated `.d.ts` source text.
   */
  generateTypes() {
    return generateTypeDefs(this);
  }

  /**
   * Registers a global middleware function in the request pipeline.
   *
   * @param {Function} fn - Middleware function `(ctx, next) => Promise<void>|void`.
   * @returns {DjongApp} The app instance for chaining.
   */
  use(fn) {
    const active = this._activePlugin;
    if (!active) {
      this.middlewares.push(fn);
      return this;
    }
    // Wrap plugin middleware so toggling the plugin off bypasses it cleanly.
    const wrapped = async (ctx, next) => {
      if (!active.enabled) return next();
      return fn(ctx, next);
    };
    wrapped._pluginName = active.name;
    this.middlewares.push(wrapped);
    return this;
  }

  /**
   * Mounts static file serving middleware for a URL prefix and local root directory.
   *
   * @param {string} urlPrefix - Public URL mount prefix.
   * @param {string} rootDir - Filesystem directory containing static assets.
   * @returns {DjongApp} The app instance for chaining.
   */
  static(urlPrefix, rootDir) {
    return this.use(serveStatic(urlPrefix, rootDir));
  }

  /**
   * Runs global middlewares as an onion pipeline, then the terminal handler.
   *
   * @param {object} ctx - Request context object.
   * @param {Function} terminal - Final handler invoked after all middlewares call `next()`.
   * @returns {Promise<void>}
   */
  async _runPipeline(ctx, terminal) {
    const middlewares = this.middlewares;
    const dispatch = async (i) => {
      if (i >= middlewares.length) return terminal();
      // Guard against a middleware invoking next() more than once.
      let called = false;
      await middlewares[i](ctx, async () => {
        if (called) return;
        called = true;
        await dispatch(i + 1);
      });
    };
    await dispatch(0);
  }

  /**
   * Discovers and registers file-based routes from a directory on disk.
   *
   * @param {string} routesDir - Path to the routes directory.
   * @returns {Promise<*>} Result from `loadFileRoutes`.
   */
  async loadRoutes(routesDir) {
    return loadFileRoutes(this, routesDir);
  }

  /**
   * Connects to any database (SQLite, JSON, HTTP SQL, Postgres, MySQL, MongoDB, Redis, etc.)
   * and registers it by name on `app.dbs` / `ctx.dbs`.
   *
   * @param {string} name - Logical database identifier.
   * @param {string|object} uriOrAdapter - Connection URI or custom adapter instance.
   * @param {object} [options={}] - Adapter connection options.
   * @returns {Promise<object>} The connected database handle.
   */
  async connectDb(name, uriOrAdapter, options = {}) {
    const conn = await connectDatabase(uriOrAdapter, options);
    this.dbs.set(name, conn);
    return conn;
  }

  /**
   * Registers an HTTP route with optional route-scoped middlewares and plugin wrapping.
   *
   * @param {string} method - HTTP method name (e.g., `GET`, `POST`).
   * @param {string} pattern - URL route pattern.
   * @param {...(Function|Function[])} handlers - Route middlewares followed by the final route handler.
   * @returns {DjongApp} The app instance for chaining.
   */
  _addRoute(method, pattern, ...handlers) {
    // Support nested handler arrays (e.g. from route groups) and treat the last function as the endpoint.
    const flat = handlers.flat().filter((fn) => typeof fn === 'function');
    const finalHandler = flat.pop();
    const routeMws = flat;

    const composed =
      routeMws.length === 0
        ? finalHandler
        : async (ctx) => {
            for (const mw of routeMws) {
              let nextCalled = false;
              await mw(ctx, () => {
                nextCalled = true;
              });
              // Abort remaining route middlewares and handler if response ended or next() was withheld.
              if (ctx.res.writableEnded || !nextCalled) return;
            }
            return finalHandler(ctx);
          };

    const active = this._activePlugin;
    // Block disabled plugin routes with 503 instead of falling through to 404.
    const wrapped = active
      ? async (ctx) => {
          if (!active.enabled) {
            ctx.json({ ok: false, error: `Plugin "${active.name}" is disabled` }, 503);
            return;
          }
          return composed(ctx);
        }
      : composed;
    this.router.add(method, pattern, wrapped);
    if (active) {
      const last = this.router.routes[this.router.routes.length - 1];
      if (last) last._pluginName = active.name;
    }
    return this;
  }

  /**
   * Registers a GET route handler.
   *
   * @param {string} pattern - URL route pattern.
   * @param {...(Function|Function[])} handlers - Route middlewares and handler.
   * @returns {DjongApp} The app instance for chaining.
   */
  get(pattern, ...handlers) {
    return this._addRoute('GET', pattern, ...handlers);
  }

  /**
   * Registers a POST route handler.
   *
   * @param {string} pattern - URL route pattern.
   * @param {...(Function|Function[])} handlers - Route middlewares and handler.
   * @returns {DjongApp} The app instance for chaining.
   */
  post(pattern, ...handlers) {
    return this._addRoute('POST', pattern, ...handlers);
  }

  /**
   * Registers a PUT route handler.
   *
   * @param {string} pattern - URL route pattern.
   * @param {...(Function|Function[])} handlers - Route middlewares and handler.
   * @returns {DjongApp} The app instance for chaining.
   */
  put(pattern, ...handlers) {
    return this._addRoute('PUT', pattern, ...handlers);
  }

  /**
   * Registers a PATCH route handler.
   *
   * @param {string} pattern - URL route pattern.
   * @param {...(Function|Function[])} handlers - Route middlewares and handler.
   * @returns {DjongApp} The app instance for chaining.
   */
  patch(pattern, ...handlers) {
    return this._addRoute('PATCH', pattern, ...handlers);
  }

  /**
   * Registers a DELETE route handler.
   *
   * @param {string} pattern - URL route pattern.
   * @param {...(Function|Function[])} handlers - Route middlewares and handler.
   * @returns {DjongApp} The app instance for chaining.
   */
  delete(pattern, ...handlers) {
    return this._addRoute('DELETE', pattern, ...handlers);
  }

  /**
   * Groups routes under a common URL prefix and optional shared middlewares:
   *   app.group('/api/v1', { middleware: [authMw] }, (api) => { api.get('/me', ...); });
   *
   * @param {string} prefix - Common URL prefix for all routes inside the group.
   * @param {object|Function} optsOrFn - Optional `{ middleware }` config or group callback.
   * @param {Function} [maybeFn] - Group callback when options are provided as the second argument.
   * @returns {DjongApp} The app instance for chaining.
   */
  group(prefix, optsOrFn, maybeFn) {
    const hasOpts = typeof optsOrFn === 'object' && optsOrFn !== null;
    const fn = hasOpts ? maybeFn : optsOrFn;
    const groupMws = hasOpts && Array.isArray(optsOrFn.middleware) ? [...optsOrFn.middleware] : [];

    // Normalize slashes so joining prefixes and child routes never produces duplicate or missing slashes.
    const cleanPrefix = prefix === '/' ? '' : '/' + prefix.replace(/^\/+|\/+$/g, '');
    const join = (p) => {
      const cleanP = p === '/' ? '' : '/' + p.replace(/^\/+/, '');
      return cleanPrefix + cleanP || '/';
    };
    const app = this;
    const scoped = {
      use: (mw) => {
        groupMws.push(mw);
        return scoped;
      },
      get: (p, ...h) => app.get(join(p), ...groupMws, ...h),
      post: (p, ...h) => app.post(join(p), ...groupMws, ...h),
      put: (p, ...h) => app.put(join(p), ...groupMws, ...h),
      patch: (p, ...h) => app.patch(join(p), ...groupMws, ...h),
      delete: (p, ...h) => app.delete(join(p), ...groupMws, ...h),
      // Propagate accumulated parent group middlewares into nested subgroups.
      group: (sub, subOptsOrFn, subMaybeFn) => {
        const subHasOpts = typeof subOptsOrFn === 'object' && subOptsOrFn !== null;
        const subFn = subHasOpts ? subMaybeFn : subOptsOrFn;
        const subMws = subHasOpts && Array.isArray(subOptsOrFn.middleware) ? subOptsOrFn.middleware : [];
        return app.group(join(sub), { middleware: [...groupMws, ...subMws] }, subFn);
      },
    };
    fn(scoped);
    return this;
  }

  /**
   * Zero-API RPC: define a validated server action callable directly from the client.
   *
   * @param {string} name - Action identifier exposed at `/__djong/rpc/<name>`.
   * @param {object|Function} schemaOrHandler - Optional validation schema or action handler.
   * @param {Function} [maybeHandler] - Action handler when a validation schema is provided.
   * @returns {DjongApp} The app instance for chaining.
   */
  action(name, schemaOrHandler, maybeHandler) {
    const hasSchema = typeof maybeHandler === 'function';
    const schema = hasSchema ? schemaOrHandler : null;
    const handler = hasSchema ? maybeHandler : schemaOrHandler;
    const active = this._activePlugin;
    this.actions.set(name, {
      schema,
      handler: active
        ? async (input, ctx) => {
            if (!active.enabled) {
              throw Object.assign(new Error(`Plugin "${active.name}" is disabled`), {
                statusCode: 503,
              });
            }
            return handler(input, ctx);
          }
        : handler,
      _pluginName: active?.name ?? null,
    });
    return this;
  }

  /**
   * Automatically broadcast collection mutations to all connected live clients.
   *
   * @param {string} collectionName - Name of the DjongDB collection to observe.
   * @param {string} [channel] - LiveHub channel name (defaults to `db:<collectionName>`).
   * @returns {Function} Unsubscribe callback from `db.onChange`.
   */
  syncCollection(collectionName, channel = `db:${collectionName}`) {
    return this.db.onChange(collectionName, (rows) => {
      this.live.broadcast(channel, rows);
    });
  }

  /**
   * Builds the per-request context object passed to middlewares, routes, and actions.
   *
   * @param {object} req - Node IncomingMessage or Fetch-adapted request shim.
   * @param {object} res - Node ServerResponse or Fetch-adapted response shim.
   * @param {object} [params={}] - Matched route path parameters.
   * @param {object} [query={}] - Parsed URL query parameters.
   * @returns {object} Request context (`ctx`).
   */
  _createContext(req, res, params = {}, query = {}) {
    const app = this;
    const hasCookie = Boolean(req.headers?.cookie);

    const ctx = {
      req,
      res,
      params,
      query,
      // Lazily verify the session cookie only when user identity is actually accessed.
      get user() {
        if (!hasCookie) return null;
        const cookies = app.auth.parseCookies(req);
        return cookies.djong_session ? app.auth.verifyToken(cookies.djong_session) : null;
      },
      get locale() {
        return app._i18n ? app._i18n.detectLocale(req, query) : 'en';
      },
      t(key, vars) {
        return app.i18n.t(ctx.locale, key, vars);
      },
      get db() {
        return app.db;
      },
      get sql() {
        return app.sql;
      },
      get dbs() {
        return app.dbs;
      },
      get cache() {
        return app.cache;
      },
      get live() {
        return app.live;
      },
      get auth() {
        return app.auth;
      },
      get queue() {
        return app.jobs;
      },
      json(data, status = 200) {
        if (res.writableEnded) return;
        res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify(data));
      },
      html(content, status = 200) {
        if (res.writableEnded) return;
        res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(content);
      },
      page(opts, status = 200) {
        ctx.html(renderPage(opts), status);
      },
      setCookie(cookieStr) {
        const val = String(cookieStr ?? '');
        if (/[\r\n]/.test(val)) {
          throw Object.assign(new Error('Invalid cookie header: CRLF characters are not allowed'), {
            statusCode: 400,
          });
        }
        res.setHeader('Set-Cookie', val);
      },
      clearCookie(name) {
        const cleanName = String(name ?? '');
        if (/[\r\n;]/.test(cleanName)) {
          throw Object.assign(new Error('Invalid cookie name'), { statusCode: 400 });
        }
        // Expire cookie using HttpOnly and SameSite=Lax flags matching session cookies.
        const isProduction = process.env.DJONG_ENV === 'production' || process.env.NODE_ENV === 'production';
        const secure = app._options.secureCookie ?? isProduction;
        res.setHeader(
          'Set-Cookie',
          `${cleanName}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure ? '; Secure' : ''}`
        );
      },
      redirect(location, status = 302, opts = {}) {
        if (res.writableEnded) return;
        const loc = String(location ?? '');
        if (/[\r\n\0]/.test(loc)) {
          throw Object.assign(new Error('Invalid redirect location: CRLF characters are not allowed'), {
            statusCode: 400,
          });
        }
        const trimmed = loc.trim();
        if (/^(?:javascript|vbscript|data):/i.test(trimmed)) {
          throw Object.assign(new Error('Invalid redirect location: unsafe URL scheme'), {
            statusCode: 400,
          });
        }
        if (!opts.allowExternal && (/^\/\//.test(trimmed) || /^\/\\/.test(trimmed))) {
          throw Object.assign(new Error('Invalid redirect location: protocol-relative redirect blocked'), {
            statusCode: 400,
          });
        }
        res.writeHead(status, { Location: loc });
        res.end();
      },
      validate(schema, data = ctx.body) {
        const resParse = schema.parse(data);
        if (!resParse.ok) {
          throw Object.assign(new Error(resParse.errors[0]?.message || 'Validation failed'), {
            statusCode: 400,
            errors: resParse.errors,
          });
        }
        return resParse.value;
      },
    };
    return ctx;
  }

  /**
   * Central HTTP request dispatcher handling built-in endpoints, RPC actions,
   * middleware pipelines, user routes, body parsing, and error responses.
   *
   * @param {object} req - Node IncomingMessage or compatible request object.
   * @param {object} res - Node ServerResponse or compatible response object.
   * @returns {Promise<void>}
   */
  async _handleRequest(req, res) {
    // Provide a fallback host so relative Node `req.url` paths resolve cleanly with `new URL()`.
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const pathname = url.pathname;
    const query = sanitizeJson(Object.fromEntries(url.searchParams.entries()));

    // Built-in client runtime (cached + gzipped)
    if (req.method === 'GET' && pathname === '/__djong/client.js') {
      const bundle = getClientBundle();
      const acceptEnc = String(req.headers['accept-encoding'] || '');
      if (acceptEnc.includes('gzip')) {
        res.writeHead(200, {
          'Content-Type': 'application/javascript; charset=utf-8',
          'Content-Encoding': 'gzip',
          'Cache-Control': 'public, max-age=3600',
        });
        res.end(bundle.gzip);
      } else {
        res.writeHead(200, {
          'Content-Type': 'application/javascript; charset=utf-8',
          'Cache-Control': 'public, max-age=3600',
        });
        res.end(bundle.raw);
      }
      return;
    }

    // Built-in realtime SSE endpoint
    if (req.method === 'GET' && pathname === '/__djong/live') {
      const ctx = this._createContext(req, res, {}, query);
      await this._runPipeline(ctx, () => this.live.handleSSE(req, res));
      return;
    }

    // Built-in health & introspection endpoint
    if (req.method === 'GET' && pathname === '/__djong/health') {
      const ctx = this._createContext(req, res, {}, query);
      ctx.json({
        ok: true,
        name: this.name,
        uptimeMs: Date.now() - this._startedAt,
        routes: this.router.list(),
        actions: [...this.actions.keys()],
        crons: this.jobs.listCrons(),
      });
      return;
    }

    const isProd = process.env.DJONG_ENV === 'production' || process.env.NODE_ENV === 'production';

    // Built-in interactive API & RPC explorer (disabled by default in production unless `{ docs: true }`)
    const docsEnabled = this._options.docs ?? !isProd;
    if (req.method === 'GET' && pathname === '/__djong/docs' && docsEnabled) {
      const ctx = this._createContext(req, res, {}, query);
      ctx.html(renderApiDocs(this));
      return;
    }

    // Built-in DjongJS Studio dashboard (disabled by default in production unless `{ studio: true }`)
    const studioEnabled = this._options.studio ?? !isProd;
    if (req.method === 'GET' && pathname === '/__djong/studio' && studioEnabled) {
      const ctx = this._createContext(req, res, {}, query);
      ctx.html(renderStudio(this));
      return;
    }

    // Built-in AI-readable app manifest (/__djong/llms.txt)
    if (req.method === 'GET' && pathname === '/__djong/llms.txt') {
      res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(renderLlmsTxt(this));
      return;
    }

    // Built-in Stateless HTTP MCP Server (/__djong/mcp)
    if (req.method === 'POST' && pathname === '/__djong/mcp' && this._mcpOptions) {
      const ctx = this._createContext(req, res, {}, query);
      try {
        await this._runPipeline(ctx, async () => {
          if (this._mcpOptions.authToken) {
            const expected = Buffer.from(`Bearer ${this._mcpOptions.authToken}`, 'utf8');
            const provided = Buffer.from(String(req.headers?.authorization || ''), 'utf8');
            if (expected.length !== provided.length || !crypto.timingSafeEqual(expected, provided)) {
              ctx.json({ ok: false, error: 'Unauthorized MCP client' }, 401);
              return;
            }
          } else if (this._mcpOptions.allowPublic !== true) {
            ctx.json({ ok: false, error: 'MCP requires authToken or allowPublic: true' }, 403);
            return;
          }
          const rpcBody = await readJsonBody(req, this.maxBodyBytes);
          const mcpReply = await handleMcpRequest(this, rpcBody, ctx);
          ctx.json(mcpReply);
        });
      } catch (err) {
        ctx.json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: err.message } }, err.statusCode ?? 400);
      }
      return;
    }

    // Built-in default favicon (prevents 404 noise unless user overrides it)
    if (req.method === 'GET' && (pathname === '/favicon.svg' || pathname === '/favicon.ico')) {
      // Allow user-defined favicon routes to take precedence over the built-in icon.
      const matchedUserFavicon = this.router.match('GET', pathname);
      if (!matchedUserFavicon) {
        const icon = getFavicon();
        if (icon) {
          res.writeHead(200, {
            'Content-Type': 'image/svg+xml; charset=utf-8',
            'Cache-Control': 'public, max-age=86400',
          });
          res.end(icon);
          return;
        }
      }
    }

    // Built-in Zero-API RPC endpoint (runs through the same middleware pipeline: CSRF, rate limit, auth, etc.)
    if (req.method === 'POST' && pathname.startsWith('/__djong/rpc/')) {
      const ctx = this._createContext(req, res, {}, query);
      let actionName;
      try {
        actionName = decodeURIComponent(pathname.slice('/__djong/rpc/'.length));
      } catch {
        ctx.json({ ok: false, error: 'Invalid RPC action encoding' }, 400);
        return;
      }
      const entry = this.actions.get(actionName);

      try {
        await this._runPipeline(ctx, async () => {
          if (!entry) {
            ctx.json({ ok: false, error: `Action "${actionName}" not found` }, 404);
            return;
          }
          const rawInput = await readJsonBody(req, this.maxBodyBytes);
          let input = rawInput;
          if (entry.schema) {
            const parsed = entry.schema.parse(rawInput);
            if (!parsed.ok) {
              ctx.json({ ok: false, errors: parsed.errors }, 400);
              return;
            }
            input = parsed.value;
          }
          const result = await entry.handler(input, ctx);
          ctx.json({ ok: true, data: result });
        });
      } catch (err) {
        if (!res.writableEnded) {
          const status = err.statusCode ?? 500;
          const safeError = status >= 500 && isProd ? 'Internal Server Error' : (err.message || 'Internal Server Error');
          ctx.json({ ok: false, error: safeError }, status);
        }
      }
      return;
    }

    // User-defined routes + middlewares
    const matched = this.router.match(req.method || 'GET', pathname);
    const ctx = this._createContext(req, res, matched?.params ?? {}, query);

    try {
      const terminal = async () => {
        if (!matched) {
          ctx.json({ ok: false, error: `Not Found: ${req.method} ${pathname}` }, 404);
          return;
        }

        if (['POST', 'PUT', 'PATCH'].includes(req.method || '')) {
          const parsed = await parseBodyByContentType(req, this.maxBodyBytes, this.maxUploadBytes);
          if (parsed.kind === 'multipart' || parsed.kind === 'form') {
            ctx.form = parsed.fields;
            ctx.files = parsed.files;
            // Expose form fields on ctx.body as well for uniform handler access.
            ctx.body = parsed.fields;
          } else {
            ctx.files = [];
            ctx.form = {};
            if (!parsed.raw) {
              ctx.body = {};
            } else {
              try {
                // Sanitize parsed JSON to strip prototype-pollution keys on user routes too.
                ctx.body = sanitizeJson(JSON.parse(parsed.raw));
              } catch {
                throw Object.assign(new Error('Invalid JSON body'), { statusCode: 400 });
              }
            }
          }
        }

        const result = await matched.handler(ctx);
        // Auto-serialize handler return values unless the handler already wrote a response.
        if (!res.writableEnded && result !== undefined) {
          if (typeof result === 'string') ctx.html(result);
          else ctx.json(result);
        }
      };

      // True onion-style middleware pipeline: code after `await next()` runs after the handler.
      await this._runPipeline(ctx, terminal);
    } catch (err) {
      if (this._errorHandler) {
        await this._errorHandler(err, ctx);
      }
      // Send a fallback JSON error only if the custom error handler did not already end the response.
      if (!res.writableEnded) {
        const status = err.statusCode ?? 500;
        const safeError = status >= 500 && isProd ? 'Internal Server Error' : (err.message || 'Internal Server Error');
        const payload = { ok: false, error: safeError };
        if (err.errors && status < 500) payload.errors = err.errors;
        ctx.json(payload, status);
      }
    }
  }

  /**
   * Returns a runtime snapshot of registered routes, actions, crons, and plugins.
   *
   * @returns {{name: string, routes: Array, actions: string[], crons: Array, plugins: string[]}} App metadata snapshot.
   */
  inspect() {
    return {
      name: this.name,
      routes: this.router.list(),
      actions: [...this.actions.keys()],
      crons: this._jobs ? this._jobs.listCrons() : [],
      plugins: [...this.plugins],
    };
  }

  /**
   * Web-Standard Fetch API adapter (Request -> Response).
   * Enables running DjongJS apps on Node, Deno, Bun, Cloudflare Workers, or future runtimes.
   *
   * @param {Request} request - Standard Fetch API Request object.
   * @returns {Promise<Response>} Standard Fetch API Response object.
   */
  async fetch(request) {
    const url = new URL(request.url);
    const headersObj = Object.fromEntries(request.headers.entries());
    const bodyText = ['GET', 'HEAD'].includes(request.method) ? '' : await request.text();
    // Minimal Node IncomingMessage shim so _handleRequest can reuse the same pipeline.
    const fakeReq = {
      method: request.method,
      url: url.pathname + url.search,
      headers: headersObj,
      socket: { remoteAddress: '127.0.0.1' },
      async *[Symbol.asyncIterator]() {
        if (bodyText) yield Buffer.from(bodyText, 'utf8');
      },
      on() {},
    };

    let statusCode = 200;
    const resHeaders = new Map();
    const chunks = [];
    // Minimal Node ServerResponse shim capturing status, headers, and body chunks.
    const fakeRes = {
      writableEnded: false,
      get statusCode() {
        return statusCode;
      },
      setHeader(k, v) {
        resHeaders.set(k.toLowerCase(), String(v));
      },
      writeHead(code, hdrs = {}) {
        statusCode = code;
        for (const [k, v] of Object.entries(hdrs)) {
          resHeaders.set(k.toLowerCase(), String(v));
        }
      },
      write(chunk) {
        chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
      },
      end(chunk) {
        if (chunk) chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
        this.writableEnded = true;
      },
    };

    await this._handleRequest(fakeReq, fakeRes);
    const outHeaders = new Headers();
    for (const [k, v] of resHeaders.entries()) outHeaders.set(k, v);
    // Fetch `Response` throws if a 204 No Content response includes a non-null body.
    const body = statusCode === 204 ? null : Buffer.concat(chunks);
    return new Response(body, { status: statusCode, headers: outHeaders });
  }

  /**
   * Hooks `SIGINT` and `SIGTERM` process signals to close servers, jobs, and databases cleanly before exit.
   */
  enableGracefulShutdown() {
    const shutdown = async () => {
      await this.close();
      process.exit(0);
    };
    process.once('SIGINT', shutdown);
    process.once('SIGTERM', shutdown);
  }

  /**
   * Starts the HTTP server. If the requested port is already in use, automatically
   * tries the next ports (port+1, port+2, ...) up to `maxPortAttempts` times.
   * Pass `{ autoPort: false }` to fail fast with EADDRINUSE instead.
   *
   * @param {number} [port=3000] - Preferred TCP port (`0` selects an ephemeral OS port).
   * @param {string} [host='127.0.0.1'] - Interface host address to bind.
   * @param {object} [options={}] - Startup options (`autoPort`, `maxPortAttempts`).
   * @returns {Promise<{port: number, host: string, url: string}>} Bound server details.
   */
  async listen(port = 3000, host = '127.0.0.1', options = {}) {
    const autoPort = options.autoPort ?? true;
    const maxAttempts = port === 0 || !autoPort ? 1 : (options.maxPortAttempts ?? 50);
    let lastErr = null;

    for (let i = 0; i < maxAttempts; i++) {
      const tryPort = port === 0 ? 0 : port + i;
      if (autoPort && (await isPortBusy(tryPort, host))) {
        continue;
      }
      try {
        const info = await new Promise((resolve, reject) => {
          const server = http.createServer((req, res) => this._handleRequest(req, res));
          if (this._ws) {
            server.on('upgrade', (req, socket) => this._ws.handleUpgrade(req, socket));
          }
          server.once('error', reject);
          server.listen(tryPort, host, () => {
            // Detach the startup rejection listener once listening succeeds.
            server.removeListener('error', reject);
            this.server = server;
            const addr = server.address();
            resolve({ port: addr.port, host, url: `http://${host}:${addr.port}` });
          });
        });
        if (i > 0) {
          console.log(`[DjongJS] Port ${port} is in use, switched to port ${info.port}`);
        }
        return info;
      } catch (err) {
        lastErr = err;
        // Only retry on port-conflict/permission errors; surface unexpected bind failures immediately.
        if (err.code !== 'EADDRINUSE' && err.code !== 'EACCES') throw err;
      }
    }
    throw lastErr ?? new Error(`No free port found starting from ${port}`);
  }

  /**
   * Gracefully stops background jobs, realtime hubs, database connections, and the HTTP server.
   *
   * @returns {Promise<void>}
   */
  async close() {
    if (this._jobs) this._jobs.stopAll();
    if (this._live) this._live.close();
    if (this._ws) this._ws.closeAll();
    if (this._sql) {
      this._sql.close();
      this._sql = null;
    }
    if (this._dbs) {
      for (const conn of this._dbs.values()) {
        if (typeof conn.close === 'function') {
          await conn.close();
        }
      }
      this._dbs.clear();
    }
    if (!this.server) return;
    await new Promise((resolve, reject) => {
      this.server.close((err) => (err ? reject(err) : resolve()));
      // Force-close idle keep-alive sockets so server shutdown completes promptly.
      this.server.closeAllConnections?.();
    });
    this.server = null;
  }
}

/**
 * Factory function that creates and returns a new `DjongApp` instance.
 *
 * @param {object} [options] - Application configuration options.
 * @returns {DjongApp} Configured DjongJS application instance.
 */
export function createApp(options) {
  return new DjongApp(options);
}
