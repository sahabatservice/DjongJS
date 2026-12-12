**Languages:** **English** | [Bahasa Indonesia](./id/migration-guides.md)

# Migration Guides

Moving from Express, React + tRPC, or Next.js to `DjongJS`.

---

## 1. Migrating from Express / Fastify

| Express | DjongJS |
| --- | --- |
| `const app = express(); app.use(express.json())` | `const app = createApp()` (JSON parsing + 1 MB limit built-in) |
| `app.get('/users/:id', (req, res) => res.json({ id: req.params.id }))` | `app.get('/users/:id', (ctx) => ctx.json({ id: ctx.params.id }))` |
| `helmet()` + `cors()` + `express-rate-limit` | `await app.useDefaults()` (or individual `secureHeaders()`, `cors()`, `rateLimit()`) |
| `express.static('public')` | `app.static('/public', './public')` |

---

## 2. Migrating from React + tRPC + Zod

- **State & Effects**: Replace `useState` / `useEffect` with `signal()`, `computed()`, and `effect()` from `/__jong/client.js` (no dependency arrays, no stale closures).
- **Schema Validation**: Replace `z.object({ ... })` with `s.object({ ... })` from `djongjs`.
- **RPC Calls**: Replace tRPC routers + client setup with `app.action('name', schema, handler)` and `await call('name', payload)`.
- **TypeScript Autocomplete**: Run `node ./bin/djong.js codegen app.js` to generate `djong.d.ts`.

---

## 3. Migrating from Next.js

| Next.js | DjongJS |
| --- | --- |
| `app/page.tsx` / `app/users/[id]/page.tsx` | `routes/index.js` / `routes/users/[id].js` via `await app.loadRoutes('./routes')` |
| Server Actions | `app.action(name, schema, handler)` (with built-in validation) |
| React Hydration | `ctx.page({ title, body, initialState, script })` (0 hydration mismatch) |
| External DB + Socket.io + BullMQ + Auth.js | Built-in `app.db`, `app.sql`, `app.connectDb`, `app.live`, `app.queue`, `app.auth` |
