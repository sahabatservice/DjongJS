**Languages:** **English** | [Bahasa Indonesia](./id/api-reference.md)

# DjongJS Complete API Reference

Complete signature and reference for every export in `djongjs` and `/__djong/client.js`.

---

## 1. Application (`createApp`, `DjongApp`)

```js
import { createApp } from 'djongjs';

const app = createApp(options);
```

### `createApp(options?)`

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `name` | `string` | `'jongJS App'` | Application name shown in `/__djong/health`, `/__djong/docs`, `/__djong/metrics` |
| `maxBodyBytes` | `number` | `1048576` (1 MB) | Maximum JSON request body size before `413 Payload Too Large` |
| `dbPath` | `string` | `':memory:'` | File path for `app.db` (`DjongDB`) |
| `sqlitePath` | `string` | `undefined` | File path for `app.sql` (`DjongSQLite`) |
| `secret` | `string` | `process.env.DJONG_SECRET` | HMAC secret for `app.auth` session tokens |
| `i18n` | `{ defaultLocale, messages }` | `{}` | Initial localization configuration |
| `ai` | `{ endpoint, apiKey, model }` | `{}` | AI endpoint configuration for `app.ai` |

### `DjongApp` Methods & Properties

| Member | Signature | Description |
| --- | --- | --- |
| `app.get/post/put/patch/delete` | `(pattern, ...middlewares, handler) => app` | Register HTTP route (`:param`, `*`) with optional per-route middlewares |
| `app.group` | `(prefix, opts?, (scoped) => void) => app` | Group routes under a prefix with optional `{ middleware: [...] }` or `scoped.use()` |
| `app.onError` | `((err, ctx) => void) => app` | Register custom global error handler |
| `app.ws` | `(pattern, (ws, info) => void) => app` | Register native RFC 6455 WebSocket endpoint |
| `app.action` | `(name, schema?, handler) => app` | Register Zero-API RPC endpoint at `POST /__djong/rpc/:name` |
| `app.use` | `(middlewareFn) => app` | Register `(ctx, next)` middleware |
| `app.static` | `(urlPrefix, rootDir) => app` | Serve static files with path-traversal protection |
| `app.loadRoutes` | `async (routesDir) => loaded[]` | Load Next-style file-based routes |
| `app.connectDb` | `async (name, uriOrAdapter, opts?) => conn` | Connect & register named database in `app.dbs` |
| `app.plugin` | `async (pluginDef, opts?) => app` | Attach a reusable plugin |
| `app.unplug` | `async (name) => boolean` | Detach plugin, run teardown, remove its routes/actions/middlewares |
| `app.enablePlugin` / `disablePlugin` | `(name) => boolean` | Toggle plugin at runtime |
| `app.listPlugins` | `() => Array<{ name, enabled, builtIn }>` | List registered plugins |
| `app.useDefaults` | `async (opts?) => app` | Attach built-in default plugins (`security`, `rate-limit`, `cors`, `metrics`) |
| `app.syncCollection` | `(collection, channel?) => unsubscribe` | Auto-broadcast `DjongDB` changes via SSE |
| `app.generateTypes` | `() => string` | Generate `djong.d.ts` TypeScript definitions |
| `app.enableMcp` | `(opts?: { authToken? }) => app` | Expose `app.action()` handlers as a Stateless HTTP MCP Server at `/__djong/mcp` |
| `app.inspect` | `() => { name, routes, actions, crons, plugins }` | Inspect registered app metadata |
| `app.fetch` | `async (request: Request) => Response` | Web-Standard Fetch API handler |
| `app.listen` | `async (port?, host?, opts?) => { port, host, url }` | Start HTTP server (auto-switches port if busy unless `{ autoPort: false }`) |
| `app.enableGracefulShutdown` | `() => void` | Drain & close on `SIGINT`/`SIGTERM` |
| `app.close` | `async () => void` | Stop crons, close SSE, DBs, and HTTP server |

---

## 2. Schema Validator (`s.*`)

```js
import { s } from 'djongjs';
```

- `s.string()` — `.min(n)`, `.max(n)`, `.nonempty()`, `.email()`
- `s.number()` — `.min(n)`, `.max(n)`, `.int()`
- `s.boolean()` — accepts `boolean`, `'true'`, `'false'`
- `s.enum(values)` — restricts to `values` array
- `s.array(itemSchema)` — validates every element
- `s.object(shape)` — validates object fields
- `s.any()` — accepts any value
- Common modifiers: `.optional()`, `.default(valueOrFn)`, `.parse(input)`, `.describe()`

---

## 3. UI, Signals & Browser Runtime

- **Isomorphic (`djongjs`)**: `signal`, `computed`, `effect`, `createRoot`, `html`, `raw`, `escapeHtml`, `renderPage`
- **Browser (`/__djong/client.js`)**: `signal`, `computed`, `effect`, `createRoot`, `h`, `mount`, `createAction`, `createStore`, `createClientRouter`, `htmlEscape`, `getInitialState`, `call`, `callOffline`, `flushOfflineQueue`, `live`

---

## 4. Built-in Batteries & Middlewares

- **Databases**: `DjongDB`, `DjongSQLite` (`query`, `get`, `run`, `migrate`, `table`), `connectDatabase(uri, opts)`, `registerDbDriver(scheme, factory)`, `listRegisteredDrivers()`
- **Auth & Crypto**: `DjongAuth` (`hashPassword`, `verifyPassword`, `signToken`, `verifyToken`, `parseCookies`, `sessionCookie`), `DjongCrypto` (`encrypt`, `decrypt`, `generateTotpSecret`, `generateTotp`, `verifyTotp`)
- **Access Control & Webhooks**: `createRbac(roleMap)`, `apiKeyAuth({ keys, header? })`, `DjongWebhooks` (`sign`, `verify`)
- **Jobs, Events & Resilience**: `DjongJobs` (`define`, `enqueue`, `enqueueBackground`, `pause`, `resume`, `getJob`, `listJobs`, `listDeadLetter`, `retryDeadLetter`, `stats`, `on`, `every`, `listCrons`, `stopAll`), `DjongEvents` (`on`, `once`, `off`, `emit`, `emitAsync`), `CircuitBreaker` (`exec`)
- **Cache, i18n & Telemetry**: `DjongCache` (`set`, `get`, `has`, `delete`, `clear`, `getOrSet`), `DjongI18n` (`addLocale`, `detectLocale`, `t`), `createTelemetry(appName)` (`middleware`, `toPrometheus`, `stats`)
- **AI & MCP**: `DjongAI` (`chat`, `streamToLive`, `structured`), `handleMcpRequest`, `listMcpTools`, `renderLlmsTxt`
- **Data, Config & Utilities**: `loadEnv`, `defineConfig`, `paginate`, `slugify`, `retry`, `pick`, `omit`, `toCsv`, `toNdjson`, `queryData`
- **Middlewares**: `secureHeaders(custom?)`, `csrfProtection(opts?)`, `rateLimit({ windowMs, max, store? })`, `cors(opts?)`, `logger(fn?)`, `compress({ threshold? })`, `serveStatic(prefix, dir)`
- **Testing & Diagnostics**: `createTestClient(app)`, `renderStudio(app)`, `renderApiDocs(app)`, `generateTypeDefs(app)`
- **Default Plugins**: `securityPlugin`, `rateLimitPlugin`, `corsPlugin`, `loggerPlugin`, `metricsPlugin`, `defaultPlugins`, `applyDefaultPlugins`
