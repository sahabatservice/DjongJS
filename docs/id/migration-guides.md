**Bahasa:** [English](../migration-guides.md) | **Bahasa Indonesia**

# Panduan Migrasi ke DjongJS

Berpindah dari Express, React + tRPC, atau Next.js ke `DjongJS`.

---

## 1. Migrasi dari Express / Fastify

| Express | DjongJS |
| --- | --- |
| `const app = express(); app.use(express.json())` | `const app = createApp()` (JSON parsing + batas 1 MB bawaan) |
| `app.get('/users/:id', (req, res) => res.json({ id: req.params.id }))` | `app.get('/users/:id', (ctx) => ctx.json({ id: ctx.params.id }))` |
| `helmet()` + `cors()` + `express-rate-limit` | `await app.useDefaults()` (atau `secureHeaders()`, `cors()`, `rateLimit()`) |
| `express.static('public')` | `app.static('/public', './public')` |

---

## 2. Migrasi dari React + tRPC + Zod

- **State & Effects**: Ganti `useState` / `useEffect` dengan `signal()`, `computed()`, dan `effect()` dari `/__jong/client.js` (tanpa dependency array).
- **Validasi Skema**: Ganti `z.object({ ... })` dengan `s.object({ ... })` dari `djongjs`.
- **RPC Calls**: Ganti router tRPC dengan `app.action('nama', schema, handler)` dan `await call('nama', payload)`.
- **Autocomplete TypeScript**: Jalankan `node ./bin/djong.js codegen app.js` untuk membuat `djong.d.ts`.

---

## 3. Migrasi dari Next.js

| Next.js | DjongJS |
| --- | --- |
| `app/page.tsx` / `app/users/[id]/page.tsx` | `routes/index.js` / `routes/users/[id].js` via `await app.loadRoutes('./routes')` |
| Server Actions | `app.action(name, schema, handler)` (dengan validasi bawaan) |
| React Hydration | `ctx.page({ title, body, initialState, script })` (tanpa hydration mismatch) |
| DB + Socket.io + BullMQ + Auth.js eksternal | Bawaan: `app.db`, `app.sql`, `app.connectDb`, `app.live`, `app.queue`, `app.auth` |
