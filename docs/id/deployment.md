**Bahasa:** [English](../deployment.md) | **Bahasa Indonesia**

# Panduan Deployment & Produksi

Karena `DjongJS` tidak membutuhkan **build step** maupun **external dependencies**, proses deploy ke produksi sangat cepat dan ringkas.

---

## 1. Environment Variables

| Variabel | Fungsi | Contoh |
| --- | --- | --- |
| `PORT` | Port HTTP server | `3000` |
| `DJONG_ENV` | Mode runtime | `production` |
| `DJONG_SECRET` | **Wajib di produksi**: secret minimal 32 karakter untuk token HMAC | `openssl rand -hex 32` |
| `DJONG_AI_ENDPOINT` | Endpoint AI OpenAI-compatible | `https://api.openai.com/v1/chat/completions` |
| `DJONG_AI_KEY` | API key untuk `app.ai` | `sk-...` |

---

## 2. Entry Point Produksi

```js
import { createApp } from 'djongjs';

export const app = createApp({
  name: 'Production App',
  sqlitePath: './data/prod.sqlite',
  secret: process.env.DJONG_SECRET,
});

await app.useDefaults({ rateLimit: { max: 120 }, logger: true });
app.enableGracefulShutdown();

const info = await app.listen(Number(process.env.PORT || 3000), '0.0.0.0');
console.log(`[DjongJS] Production server listening at ${info.url}`);
```

Jalankan dengan:

```bash
node ./bin/djong.js start app.js
```

---

## 3. Deploy dengan Docker

```dockerfile
FROM node:22-alpine
WORKDIR /app
COPY . .
ENV DJONG_ENV=production
EXPOSE 3000
CMD ["node", "app.js"]
```

---

## 4. Konfigurasi Nginx (Dukungan Realtime SSE)

Saat memakai `app.live` (SSE di `/__djong/live`), matikan `proxy_buffering` agar event realtime langsung terkirim:

```nginx
location / {
  proxy_pass http://127.0.0.1:3000;
  proxy_http_version 1.1;
  proxy_set_header Host $host;
  proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
  proxy_buffering off;
  proxy_cache off;
}
```

---

## 5. Deploy Edge / Serverless (`app.fetch`)

Jalankan `DjongJS` di Cloudflare Workers, Deno Deploy, atau Bun tanpa TCP server:

```js
import { app } from './app.js';

export default {
  fetch: (request) => app.fetch(request),
};
```

---

## 6. Monitoring Health & Metrics

- **Liveness / Readiness**: `GET /__djong/health` -> `200 OK`
- **Metrics Runtime** (jika `useDefaults()` aktif): `GET /__djong/metrics`

---

## 7. Production Docker & Compose

Repositori ini menyertakan `Dockerfile` dan `docker-compose.yml` zero-dependency yang telah diperkeras untuk lingkungan produksi:

- **Runtime zero-dependency**: Berbasis `node:22-alpine` tanpa `npm install` maupun tahap build tambahan.
- **Eksekusi non-root**: Berjalan sebagai pengguna `node` tanpa hak root (`USER node`) dengan kepemilikan direktori yang sesuai.
- **Konfigurasi produksi**: Menetapkan `DJONG_ENV=production`, `NODE_ENV=production`, dan `PORT=3000`.
- **Healthcheck bawaan**: Memeriksa `http://127.0.0.1:3000/__djong/health` setiap 30 detik melalui `fetch` native Node.

Jalankan stack produksi dengan Docker Compose:

```bash
docker compose up --build -d
```

Periksa status kontainer dan log:

```bash
docker compose ps
docker compose logs -f
```
