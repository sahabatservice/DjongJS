**Languages:** **English** | [Bahasa Indonesia](./id/deployment.md)

# Deployment & Production Guide

Because `DjongJS` has **zero build steps** and **zero external dependencies**, deploying to production is fast and predictable.

---

## 1. Environment Variables

| Variable | Purpose | Example |
| --- | --- | --- |
| `PORT` | HTTP listen port | `3000` |
| `DJONG_ENV` | Runtime mode | `production` |
| `DJONG_SECRET` | **Required in prod**: 32+ char secret for HMAC session tokens | `openssl rand -hex 32` |
| `DJONG_AI_ENDPOINT` | OpenAI-compatible AI endpoint | `https://api.openai.com/v1/chat/completions` |
| `DJONG_AI_KEY` | API key for `app.ai` | `sk-...` |

---

## 2. Production Entry Point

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

Start with:

```bash
node ./bin/djong.js start app.js
```

---

## 3. Docker Deployment

```dockerfile
FROM node:22-alpine
WORKDIR /app
COPY . .
ENV DJONG_ENV=production
EXPOSE 3000
CMD ["node", "app.js"]
```

No `npm ci` or build step needed if you have zero external DB drivers!

---

## 4. Nginx / Reverse Proxy (SSE Realtime Support)

When using `app.live` (SSE at `/__djong/live`), disable proxy buffering so live events stream immediately:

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

## 5. Edge / Serverless Deployment (`app.fetch`)

Run `DjongJS` on Cloudflare Workers, Deno Deploy, or Bun without a TCP server:

```js
import { app } from './app.js';

export default {
  fetch: (request) => app.fetch(request),
};
```

---

## 6. Health & Metrics Probes

- **Liveness / Readiness**: `GET /__djong/health` -> `200 OK`
- **Runtime Metrics** (when `metricsPlugin` / `useDefaults()` is active): `GET /__djong/metrics`

---

## 7. Production Docker & Compose

The repository includes a hardened, zero-dependency `Dockerfile` and `docker-compose.yml` ready for production deployments:

- **Zero-dependency runtime**: Built on `node:22-alpine` with no `npm install` or build step required.
- **Non-root execution**: Runs as the unprivileged `node` user (`USER node`) with directory ownership configured.
- **Production environment**: Sets `DJONG_ENV=production`, `NODE_ENV=production`, and `PORT=3000`.
- **Built-in healthcheck**: Polls `http://127.0.0.1:3000/__djong/health` every 30 seconds via Node's native `fetch`.

Launch the production stack with Docker Compose:

```bash
docker compose up --build -d
```

Inspect container health and logs:

```bash
docker compose ps
docker compose logs -f
```
