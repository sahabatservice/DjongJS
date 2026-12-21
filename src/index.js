/**
 * Public entry point for the DjongJS zero-dependency full-stack framework.
 * Re-exports core application primitives, batteries-included backend modules,
 * default plugins, and isomorphic reactive UI / SSR helpers.
 */

// Core application, schema validation, routing, tooling, and testing
export { DjongApp, createApp } from './core/app.js';
export { s } from './core/schema.js';
export { Router } from './core/router.js';
export { loadFileRoutes } from './core/file-router.js';
export { generateTypeDefs, renderApiDocs } from './core/codegen.js';
export { renderStudio } from './core/studio.js';
export { DJONG_VERSION } from './core/app.js';
export { renderPlayground } from './core/playground.js';
export { handleMcpRequest, listMcpTools, renderLlmsTxt } from './core/mcp.js';
export { createTestClient } from './core/testing.js';

// Batteries-included backend modules (database, auth, jobs, AI, realtime, security)
export { DjongDB } from './batteries/db.js';
export { DjongSQLite } from './batteries/sqlite.js';
export { connectDatabase, registerDbDriver, listRegisteredDrivers } from './batteries/db-adapters.js';
export { DjongAuth, createLoginGuard } from './batteries/auth.js';
export { DjongCrypto } from './batteries/crypto.js';
export { DjongJobs } from './batteries/jobs.js';
export { DjongAI } from './batteries/ai.js';
export { DjongI18n } from './batteries/i18n.js';
export { DjongCache } from './batteries/cache.js';
export { createTelemetry } from './batteries/telemetry.js';
export { paginate, slugify, retry, pick, omit } from './batteries/utils.js';
export { DjongEvents } from './batteries/events.js';
export { DjongWebhooks } from './batteries/webhooks.js';
export { toCsv, toNdjson } from './batteries/export.js';
export { queryData } from './batteries/query.js';
export { CircuitBreaker } from './batteries/resilience.js';
export { createRbac, apiKeyAuth } from './batteries/rbac.js';
export { loadEnv, defineConfig } from './batteries/env.js';
export { LiveHub } from './batteries/live.js';
export { serveStatic } from './batteries/static.js';
export { DjongWS } from './batteries/ws.js';
export { parseMultipartBuffer, parseBodyByContentType } from './batteries/upload.js';
export {
  secureHeaders,
  rateLimit,
  cors,
  logger,
  csrfProtection,
  isSafeExternalUrl,
  redactSecrets,
} from './batteries/security.js';
export { compress } from './batteries/compress.js';

// Built-in default plugins
export {
  securityPlugin,
  rateLimitPlugin,
  corsPlugin,
  loggerPlugin,
  metricsPlugin,
  defaultPlugins,
  applyDefaultPlugins,
} from './plugins/defaults.js';
export {
  DJONG_PLUGIN_CONTRACT_VERSION,
  definePlugin,
  satisfiesDjongVersion,
} from './plugins/contract.js';

// Isomorphic reactive signals and SSR rendering utilities
export { signal, effect, computed, createRoot, renderPage, escapeHtml, html, raw } from './ui/index.js';
