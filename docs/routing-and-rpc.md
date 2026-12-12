**Languages:** **English** | [Bahasa Indonesia](./id/routing-and-rpc.md)

# Routing, Middlewares & Zero-API RPC

## 1. Programmatic HTTP Routing

Register routes directly on your `app` instance:

```js
import { createApp } from 'djongjs';

const app = createApp({ name: 'My API' });

app.get('/', (ctx) => {
  ctx.json({ message: 'Welcome to DjongJS' });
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

| Property / Method | Description |
| --- | --- |
| `ctx.params` | Dynamic route params (`:id`, `*`) |
| `ctx.query` | Parsed URL query parameters |
| `ctx.body` | Parsed JSON body (for `POST`, `PUT`, `PATCH`) |
| `ctx.user` | Verified user payload from `jong_session` cookie (or `null`) |
| `ctx.db` | Embedded reactive `DjongDB` instance |
| `ctx.live` | `LiveHub` SSE broadcaster |
| `ctx.auth` | `DjongAuth` helper |
| `ctx.queue` | `DjongJobs` queue & cron helper |
| `ctx.json(data, status)` | Send JSON response |
| `ctx.html(str, status)` | Send raw HTML response |
| `ctx.page(opts, status)` | Render full SSR page with `window.__JONG_STATE__` |
| `ctx.setCookie(str)` | Set `Set-Cookie` header |

---

## 2. File-Based Routing (`app.loadRoutes`)

Automatically map files in a `routes/` folder to URL paths:

| File Path | URL Pattern |
| --- | --- |
| `routes/index.js` | `/` |
| `routes/about.js` | `/about` |
| `routes/users/[id].js` | `/users/:id` |
| `routes/docs/[...slug].js` | `/docs/*` |

Export named HTTP method handlers (`GET`, `POST`, `PUT`, `PATCH`, `DELETE`) or a default/page handler:

```js
// routes/users/[id].js
export function GET(ctx) {
  ctx.json({ id: ctx.params.id });
}

export function DELETE(ctx) {
  ctx.json({ deleted: ctx.params.id });
}
```

Load all routes at startup:

```js
await app.loadRoutes('./routes');
```

---

## 3. Middlewares, Security & Static Assets

```js
import { createApp, secureHeaders, rateLimit } from 'djongjs';

const app = createApp();

// Security headers (nosniff, X-Frame-Options: DENY, Referrer-Policy, COOP)
app.use(secureHeaders());

// Built-in IP rate limiter (returns 429 when exceeded)
app.use(rateLimit({ windowMs: 60_000, max: 100 }));

// Serve static files with path-traversal protection
app.static('/public', './public');
```

Custom middleware follows the standard `(ctx, next)` pattern:

```js
app.use(async (ctx, next) => {
  const start = Date.now();
  await next();
  console.log(`${ctx.req.method} ${ctx.req.url} - ${Date.now() - start}ms`);
});
```

---

## 4. Zero-API RPC (`app.action` + `s.*` Schema Validator)

Skip writing manual REST/GraphQL endpoints and validation boilerplate. Define a validated server action once:

```js
import { createApp, s } from 'djongjs';

const app = createApp();

app.action(
  'users.register',
  s.object({
    name: s.string().min(2).max(50),
    email: s.string().email(),
    role: s.enum(['member', 'admin']).default('member'),
    age: s.number().int().min(13).optional(),
  }),
  async (input, ctx) => {
    return { registered: input };
  }
);
```

Call it directly from the browser via `/__djong/client.js`:

```js
import { call } from '/__djong/client.js';

const result = await call('users.register', {
  name: 'Andi',
  email: 'andi@jong.dev',
});
```

If validation fails, `DjongJS` automatically returns `400 Bad Request` with structured field errors (`{ ok: false, errors: [{ path, message }] }`).

### Available Schema Validators (`s.*`)

- `s.string()` — `.min(n)`, `.max(n)`, `.nonempty()`, `.email()`
- `s.number()` — `.min(n)`, `.max(n)`, `.int()`
- `s.boolean()` — accepts `boolean` or `'true'`/`'false'`
- `s.enum([...])` — restricts to allowed values
- `s.array(itemSchema)` — validates every element
- `s.object({ ... })` — validates nested object shapes
- `s.any()` — accepts any value
- Every schema supports `.optional()` and `.default(value)`.
