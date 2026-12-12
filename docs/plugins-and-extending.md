**Languages:** **English** | [Bahasa Indonesia](./id/plugins-and-extending.md)

# Plugins & Extending DjongJS

Anyone can extend `DjongJS` with reusable plugins using `app.plugin(pluginDef, options)`.

---

## 1. Writing a Plugin

A plugin can be either a **named object** `{ name, setup(app, options) }` or a **function** `(app, options) => { ... }`:

```js
import { s } from 'djongjs';

export const auditLogPlugin = {
  name: 'audit-log',
  async setup(app, options = {}) {
    const collection = options.collection || 'audit_logs';

    app.use(async (ctx, next) => {
      await next();
      if (ctx.req.method !== 'GET') {
        app.db.collection(collection).insert({
          method: ctx.req.method,
          url: ctx.req.url,
          status: ctx.res.statusCode,
        });
      }
    });

    app.action('audit.list', s.object({}), async () => {
      return app.db.collection(collection).find();
    });
  },
};
```

---

## 2. Registering, Toggling & Unplugging Plugins

```js
import { createApp } from 'djongjs';
import { auditLogPlugin } from './plugins/audit-log.js';

const app = createApp();

// Plug
await app.plugin(auditLogPlugin, { collection: 'events' });

// Toggle at runtime (disable / enable without losing registration)
app.disablePlugin('audit-log');
app.enablePlugin('audit-log');

// Unplug completely (runs teardown() and removes all plugin routes, actions, and middlewares)
await app.unplug('audit-log');
```

- **Idempotent by name**: Registering the same named plugin twice is safely skipped.
- **Introspectable**: Registered plugins appear in `app.listPlugins()` and `app.inspect().plugins`.
- **Teardown hook**: Return a cleanup function from `setup(app, opts)` or define `teardown(app)` on the plugin object.

---

## 3. Built-in Default Plugins (`app.useDefaults()`)

`DjongJS` ships with ready-to-use default plugins that you can attach in one line and toggle or unplug individually:

- `jong:security` (`securityPlugin`) — `secureHeaders()` + `csrfProtection()`
- `jong:rate-limit` (`rateLimitPlugin`) — `rateLimit()`
- `jong:cors` (`corsPlugin`) — `cors()`
- `jong:metrics` (`metricsPlugin`) — exposes `GET /__jong/metrics`
- `jong:logger` (`loggerPlugin`) — optional request logger (`{ logger: true }`)

```js
const app = createApp();
await app.useDefaults({ rateLimit: { max: 120 }, logger: true });

// Unplug or disable any default plugin anytime:
app.disablePlugin('jong:cors');
await app.unplug('jong:metrics');
```
