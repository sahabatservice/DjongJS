**Bahasa:** [English](../routing-and-rpc.md) | **Bahasa Indonesia**

# Routing, Middleware & Zero-API RPC

## 1. HTTP Routing Programatik

Daftarkan route langsung di instance `app`:

```js
import { createApp } from 'djongjs';

const app = createApp({ name: 'My API' });

app.get('/', (ctx) => {
  ctx.json({ message: 'Selamat datang di DjongJS' });
});

app.get('/users/:id', (ctx) => {
  ctx.json({ userId: ctx.params.id, filter: ctx.query.filter });
});

app.post('/items', (ctx) => {
  ctx.json({ created: ctx.body }, 201);
});

app.get('/files/*', (ctx) => {
  ctx.json({ path: ctx.params['*'] });
});
```

### Request Context (`ctx`)

| Properti / Method | Deskripsi |
| --- | --- |
| `ctx.params` | Parameter route dinamis (`:id`, `*`) |
| `ctx.query` | Query parameter URL yang sudah diparsing |
| `ctx.body` | Body JSON yang sudah disanitasi (untuk `POST`, `PUT`, `PATCH`) |
| `ctx.user` | Payload user terverifikasi dari cookie `jong_session` (atau `null`) |
| `ctx.locale` / `ctx.t()` | Bahasa aktif & helper terjemahan i18n |
| `ctx.db` / `ctx.sql` | Database JSON reaktif (`DjongDB`) & SQLite (`DjongSQLite`) |
| `ctx.cache` | TTL Cache bawaan (`DjongCache`) |
| `ctx.live` | Broadcaster SSE (`LiveHub`) |
| `ctx.auth` | Helper autentikasi & session (`DjongAuth`) |
| `ctx.queue` | Background job queue & cron (`DjongJobs`) |
| `ctx.json(data, status)` | Mengirim respons JSON |
| `ctx.html(str, status)` | Mengirim respons HTML |
| `ctx.page(opts, status)` | Render halaman SSR lengkap dengan `window.__JONG_STATE__` |

---

## 2. File-Based Routing (`app.loadRoutes`)

Petakan file di folder `routes/` ke path URL secara otomatis:

| Path File | Pola URL |
| --- | --- |
| `routes/index.js` | `/` |
| `routes/about.js` | `/about` |
| `routes/users/[id].js` | `/users/:id` |
| `routes/docs/[...slug].js` | `/docs/*` |

---

## 3. Middleware, Keamanan & Static Assets

```js
import { createApp, secureHeaders, csrfProtection, rateLimit, cors, logger } from 'djongjs';

const app = createApp();

app.use(logger());
app.use(secureHeaders());
app.use(csrfProtection());
app.use(cors());
app.use(rateLimit({ windowMs: 60_000, max: 100 }));
app.static('/public', './public');
```

---

## 4. Zero-API RPC (`app.action` + Validator `s.*`)

Tidak perlu bikin endpoint REST/GraphQL manual. Definisikan server action sekali:

```js
import { createApp, s } from 'djongjs';

const app = createApp();

app.action(
  'users.register',
  s.object({
    name: s.string().min(2).max(50),
    email: s.string().email(),
    role: s.enum(['member', 'admin']).default('member'),
  }),
  async (input) => ({ registered: input })
);
```

Lalu panggil langsung dari browser via `/__djong/client.js`:

```js
import { call } from '/__djong/client.js';

const result = await call('users.register', {
  name: 'Andi',
  email: 'andi@jong.dev',
});
```
