**Bahasa:** [English](../architecture.md) | **Bahasa Indonesia**

# Arsitektur & Cara Kerja Internal

Bagaimana `DjongJS` mencapai **0 external dependencies**, **~2.8 KB gzipped client runtime**, dan **alokasi memori lazy**.

---

## 1. Siklus Hidup Request

```mermaid
flowchart TD
  Req["Request HTTP / Fetch Masuk"] --> BuiltIn{"Endpoint Bawaan?"}
  BuiltIn -- "/__djong/client.js" --> Gzip["Runtime Browser Cached Gzip (~2.8 KB)"]
  BuiltIn -- "/__djong/live" --> SSE["Stream SSE LiveHub"]
  BuiltIn -- "/__djong/docs" --> Docs["Explorer API & RPC Interaktif"]
  BuiltIn -- "/__djong/health" --> Health["JSON Health & Introspection"]
  BuiltIn -- "/__djong/rpc/:name" --> RPC["Baca JSON (maxBodyBytes + sanitizeJson) -> Validasi s.* -> Handler Action"]
  BuiltIn -- "Bukan" --> MW["Pipeline Middleware (Security, CSRF, CORS, RateLimit, Static, Logger)"]
  MW --> Router["Pencocokan Segment / File-Based Router"]
  Router --> Handler["Handler Route (Lazy ctx getters) -> JSON / HTML / Halaman SSR"]
```

---

## 2. Inisialisasi Lazy untuk Batteries

Di `DjongApp` dan `ctx`, subsistem (`db`, `dbs`, `live`, `auth`, `jobs`, `ai`, `i18n`, `cache`) **tidak** dibuat saat startup. Semuanya diinisialisasi hanya saat pertama kali diakses lewat getter JavaScript sehingga pemakaian memori tetap minimal.

---

## 3. Zero-Hydration SSR + Fine-Grained Signals

1. Server merender HTML langsung lewat `html\`...\`` dan `ctx.page()`, lalu menyematkan state awal secara aman di `window.__DJONG_STATE__`.
2. Browser memuat `/__djong/client.js` (di-cache di memori + gzip **~2,876 bytes**).
3. `signal()`, `computed()`, dan `effect()` hanya memperbarui node DOM yang terikat ke state terkait — tanpa Virtual DOM diffing dan tanpa hydration seluruh tree.
