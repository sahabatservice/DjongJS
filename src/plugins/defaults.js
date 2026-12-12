import { secureHeaders, csrfProtection, rateLimit, cors, logger } from '../batteries/security.js';

/**
 * Built-in security plugin that installs hardened HTTP response headers and
 * CSRF origin/header protection (enabled unless `opts.csrf === false`).
 */
export const securityPlugin = {
  name: 'djong:security',
  builtIn: true,
  setup(app, opts = {}) {
    app.use(secureHeaders(opts.headers));
    // CSRF protection is on by default; callers must explicitly pass false to opt out
    if (opts.csrf !== false) {
      app.use(csrfProtection(opts.csrf));
    }
  },
};

/**
 * Built-in rate-limiting plugin (defaults to 100 requests per 60-second window).
 */
export const rateLimitPlugin = {
  name: 'djong:rate-limit',
  builtIn: true,
  setup(app, opts = {}) {
    app.use(rateLimit({ windowMs: opts.windowMs ?? 60_000, max: opts.max ?? 100 }));
  },
};

/**
 * Built-in Cross-Origin Resource Sharing (CORS) middleware plugin.
 */
export const corsPlugin = {
  name: 'djong:cors',
  builtIn: true,
  setup(app, opts = {}) {
    app.use(cors(opts));
  },
};

/**
 * Built-in request logging middleware plugin (opt-in via `options.logger`).
 */
export const loggerPlugin = {
  name: 'djong:logger',
  builtIn: true,
  setup(app, opts = {}) {
    app.use(logger(opts.fn));
  },
};

/**
 * Built-in diagnostics plugin exposing process memory, uptime, and registry counts
 * at `GET /__djong/metrics`.
 */
export const metricsPlugin = {
  name: 'djong:metrics',
  builtIn: true,
  setup(app) {
    app.get('/__djong/metrics', (ctx) => {
      const mem = process.memoryUsage();
      ctx.json({
        ok: true,
        name: app.name,
        uptimeMs: Date.now() - app._startedAt,
        rssBytes: mem.rss,
        heapUsedBytes: mem.heapUsed,
        routesCount: app.router.list().length,
        actionsCount: app.actions.size,
        dbsCount: app.dbs.size,
        plugins: app.listPlugins(),
      });
    });
  },
};

/**
 * Ordered list of default built-in plugins installed by `applyDefaultPlugins()`.
 * Excludes `loggerPlugin`, which is enabled only when requested in options.
 */
export const defaultPlugins = [
  securityPlugin,
  rateLimitPlugin,
  corsPlugin,
  metricsPlugin,
];

/**
 * Installs the standard battery of default DjongJS plugins.
 * Any plugin can be individually disabled or unplugged at runtime via:
 *   app.disablePlugin('djong:rate-limit') or await app.unplug('djong:cors')
 */
export async function applyDefaultPlugins(app, options = {}) {
  await app.plugin(securityPlugin, options.security);
  await app.plugin(rateLimitPlugin, options.rateLimit);
  await app.plugin(corsPlugin, options.cors);
  await app.plugin(metricsPlugin, options.metrics);
  if (options.logger) {
    // Allow shorthand `logger: true` in addition to an options object
    await app.plugin(loggerPlugin, options.logger === true ? {} : options.logger);
  }
  return app;
}
