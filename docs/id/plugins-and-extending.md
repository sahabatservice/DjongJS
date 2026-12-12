**Bahasa:** [English](../plugins-and-extending.md) | **Bahasa Indonesia**

# Plugin & Ekstensi DjongJS

Siapa saja bisa memperluas fitur `DjongJS` dengan plugin reusable menggunakan `app.plugin(pluginDef, options)`.

---

## 1. Membuat Plugin

Plugin bisa berupa **objek bernama** `{ name, setup(app, options) }` atau **fungsi** `(app, options) => { ... }`:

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

## 2. Memasang, Toggle & Melepas Plugin

```js
import { createApp } from 'djongjs';
import { auditLogPlugin } from './plugins/audit-log.js';

const app = createApp();

// Pasang plugin
await app.plugin(auditLogPlugin, { collection: 'events' });

// Matikan / nyalakan sementara di runtime
app.disablePlugin('audit-log');
app.enablePlugin('audit-log');

// Lepas plugin sepenuhnya (menjalankan teardown() dan menghapus route, action, & middleware)
await app.unplug('audit-log');
```

- **Idempotent**: Plugin bernama sama yang didaftarkan dua kali otomatis dilewati.
- **Terinspeksi**: Daftar plugin aktif terlihat di `app.listPlugins()` dan `app.inspect().plugins`.

---

## 3. Default Plugins Bawaan (`app.useDefaults()`)

`DjongJS` menyediakan plugin bawaan siap pakai yang bisa dipasang dalam 1 baris dan dilepas kapan saja:

- `jong:security` (`securityPlugin`) — `secureHeaders()` + `csrfProtection()`
- `jong:rate-limit` (`rateLimitPlugin`) — `rateLimit()`
- `jong:cors` (`corsPlugin`) — `cors()`
- `jong:metrics` (`metricsPlugin`) — menyediakan `GET /__jong/metrics`
- `jong:logger` (`loggerPlugin`) — request logger opsional (`{ logger: true }`)

```js
const app = createApp();
await app.useDefaults({ rateLimit: { max: 120 }, logger: true });

// Lepas atau matikan plugin bawaan mana pun:
app.disablePlugin('jong:cors');
await app.unplug('jong:metrics');
```
