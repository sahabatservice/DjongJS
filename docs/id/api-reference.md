**Bahasa:** [English](../api-reference.md) | **Bahasa Indonesia**

# Referensi API Lengkap DjongJS

Tanda tangan (signature) lengkap untuk seluruh export di `djongjs` dan `/__djong/client.js`.

---

## 1. Aplikasi (`createApp`, `DjongApp`)

```js
import { createApp } from 'djongjs';

const app = createApp(options);
```

### `createApp(options?)`

| Opsi | Tipe | Default | Deskripsi |
| --- | --- | --- | --- |
| `name` | `string` | `'jongJS App'` | Nama aplikasi di `/__djong/health`, `/__djong/docs`, `/__djong/metrics` |
| `maxBodyBytes` | `number` | `1048576` (1 MB) | Batas maksimal body JSON sebelum `413 Payload Too Large` |
| `dbPath` | `string` | `':memory:'` | Path file untuk `app.db` (`DjongDB`) |
| `sqlitePath` | `string` | `undefined` | Path file untuk `app.sql` (`DjongSQLite`) |
| `secret` | `string` | `process.env.DJONG_SECRET` | Secret HMAC untuk token session `app.auth` |
| `i18n` | `{ defaultLocale, messages }` | `{}` | Konfigurasi awal multi-bahasa |
| `ai` | `{ endpoint, apiKey, model }` | `{}` | Konfigurasi endpoint AI untuk `app.ai` |

### Method & Properti `DjongApp`

| Member | Signature | Deskripsi |
| --- | --- | --- |
| `app.get/post/put/patch/delete` | `(pattern, ...middlewares, handler) => app` | Mendaftarkan route HTTP (`:param`, `*`) dengan middleware per-route opsional |
| `app.group` | `(prefix, opts?, (scoped) => void) => app` | Mengelompokkan route dengan `{ middleware: [...] }` atau `scoped.use()` |
| `app.onError` | `((err, ctx) => void) => app` | Mendaftarkan global error handler kustom |
| `app.ws` | `(pattern, (ws, info) => void) => app` | Mendaftarkan endpoint WebSocket RFC 6455 native |
| `app.action` | `(name, schema?, handler) => app` | Mendaftarkan Zero-API RPC di `POST /__djong/rpc/:name` |
| `app.use` | `(middlewareFn) => app` | Mendaftarkan middleware `(ctx, next)` |
| `app.static` | `(urlPrefix, rootDir) => app` | Menyajikan file statis dengan proteksi path-traversal |
| `app.loadRoutes` | `async (routesDir) => loaded[]` | Memuat file-based routes ala Next.js |
| `app.connectDb` | `async (name, uriOrAdapter, opts?) => conn` | Menghubungkan & mendaftarkan database ke `app.dbs` |
| `app.plugin` | `async (pluginDef, opts?) => app` | Memasang plugin reusable |
| `app.unplug` | `async (name) => boolean` | Melepas plugin, menjalankan teardown, dan menghapus route/action/middleware-nya |
| `app.enablePlugin` / `disablePlugin` | `(name) => boolean` | Mengaktifkan / mematikan plugin di runtime |
| `app.listPlugins` | `() => Array<{ name, enabled, builtIn }>` | Melihat daftar plugin terdaftar |
| `app.useDefaults` | `async (opts?) => app` | Memasang default plugins (`security`, `rate-limit`, `cors`, `metrics`) |
| `app.syncCollection` | `(collection, channel?) => unsubscribe` | Auto-broadcast mutasi `DjongDB` via SSE |
| `app.generateTypes` | `() => string` | Menghasilkan deklarasi TypeScript `djong.d.ts` |
| `app.enableMcp` | `(opts?: { authToken? }) => app` | Mengekspos `app.action()` sebagai Stateless HTTP MCP Server di `/__djong/mcp` |
| `app.inspect` | `() => { name, routes, actions, crons, plugins }` | Inspeksi metadata aplikasi |
| `app.fetch` | `async (request: Request) => Response` | Handler Web-Standard Fetch API |
| `app.listen` | `async (port?, host?, opts?) => { port, host, url }` | Menjalankan server HTTP (otomatis pindah port jika terpakai, kecuali `{ autoPort: false }`) |
| `app.enableGracefulShutdown` | `() => void` | Menutup koneksi dengan aman saat `SIGINT`/`SIGTERM` |
| `app.close` | `async () => void` | Menghentikan cron, menutup SSE, DB, dan HTTP server |

---

## 2. Validator Skema (`s.*`)

- `s.string()` (`.min(n)`, `.max(n)`, `.nonempty()`, `.email()`), `s.number()` (`.min(n)`, `.max(n)`, `.int()`), `s.boolean()`, `s.enum(values)`, `s.array(itemSchema)`, `s.object(shape)`, `s.any()`.
- Modifier umum: `.optional()`, `.default(val)`, `.parse(input)`, `.describe()`.

---

## 3. UI, Signals & Runtime Browser

- **Isomorphic (`djongjs`)**: `signal`, `computed`, `effect`, `createRoot`, `html`, `raw`, `escapeHtml`, `renderPage`.
- **Browser (`/__djong/client.js`)**: `signal`, `computed`, `effect`, `createRoot`, `h`, `mount`, `createAction`, `createStore`, `createClientRouter`, `htmlEscape`, `getInitialState`, `call`, `callOffline`, `flushOfflineQueue`, `live`.

---

## 4. Batteries & Middleware Bawaan

- **Databases**: `DjongDB`, `DjongSQLite` (`query`, `get`, `run`, `migrate`, `table`), `connectDatabase`, `registerDbDriver`, `listRegisteredDrivers`
- **Auth & Crypto**: `DjongAuth`, `DjongCrypto` (`encrypt`, `decrypt`, `generateTotpSecret`, `generateTotp`, `verifyTotp`)
- **Access Control & Webhooks**: `createRbac`, `apiKeyAuth`, `DjongWebhooks` (`sign`, `verify`)
- **Jobs, Events & Resilience**: `DjongJobs` (`define`, `enqueue`, `enqueueBackground`, `pause`, `resume`, `getJob`, `listJobs`, `listDeadLetter`, `retryDeadLetter`, `stats`, `on`, `every`, `listCrons`, `stopAll`), `DjongEvents`, `CircuitBreaker`
- **Cache, i18n & Telemetry**: `DjongCache`, `DjongI18n`, `createTelemetry` (`middleware`, `toPrometheus`, `stats`)
- **AI & MCP**: `DjongAI` (`chat`, `streamToLive`, `structured`), `handleMcpRequest`, `listMcpTools`, `renderLlmsTxt`
- **Data, Config & Utilities**: `loadEnv`, `defineConfig`, `paginate`, `slugify`, `retry`, `pick`, `omit`, `toCsv`, `toNdjson`, `queryData`
- **Middlewares**: `secureHeaders`, `csrfProtection`, `rateLimit`, `cors`, `logger`, `compress`, `serveStatic`
- **Testing & Diagnostics**: `createTestClient`, `renderStudio`, `renderApiDocs`, `generateTypeDefs`
- **Default Plugins**: `securityPlugin`, `rateLimitPlugin`, `corsPlugin`, `loggerPlugin`, `metricsPlugin`, `defaultPlugins`, `applyDefaultPlugins`
