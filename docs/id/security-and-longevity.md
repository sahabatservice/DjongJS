**Bahasa:** [English](../security-and-longevity.md) | **Bahasa Indonesia**

# Arsitektur Keamanan & Umur Panjang 20 Tahun

`DjongJS` dirancang agar tetap **bisa dijalankan, mudah diaudit, dan aman hingga 20 tahun ke depan**.

---

## Kenapa DjongJS Tahan 20 Tahun?

- **0 External Dependencies**: Tidak ada ratusan package npm yang rentan supply-chain attack atau terbengkalai.
- **Zero Build Lock-in**: Berjalan langsung sebagai ECMAScript Modules (`.js`) standar tanpa Webpack/Babel.
- **Web-Standard `app.fetch(Request)`**: Aplikasi bisa dijalankan di Node.js, Deno, Bun, Cloudflare Workers, maupun runtime JavaScript masa depan.

```js
export default {
  fetch: (request) => app.fetch(request),
};
```

---

## Model Keamanan Berlapis (Defense-in-Depth)

| Lapisan | Proteksi | Mekanisme |
| --- | --- | --- |
| **Input & Memori** | Batas Payload DoS (`maxBodyBytes`) | Menolak body JSON berlebih (`413 Payload Too Large`, default 1 MB) |
| **JSON Parsing** | Prototype Pollution Guard | Menghapus key `__proto__`, `constructor`, `prototype` |
| **Validasi RPC** | Skema Ketat (`s.*`) | Menolak tipe/panjang tidak valid (`400`) sebelum handler berjalan |
| **Anti-XSS** | Auto-Escaping `html` Template | Otomatis escape `&`, `<`, `>`, `"`, `'` kecuali dibungkus `raw()` |
| **Anti-CSRF** | `csrfProtection()` Middleware | Memverifikasi `Origin` vs `Host` pada request mutasi (`403`) |
| **HTTP Hardening** | `secureHeaders()` Middleware | Mengatur `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `COOP`, `Permissions-Policy` |
| **Rate Limiting** | `rateLimit()` Middleware | Membatasi request per-IP (`429 Too Many Requests`) |
| **Static Assets** | Path-Traversal Guard | Mendekode URL mentah dan memblokir `..` dengan `403 Forbidden` |
| **Autentikasi** | `scrypt` + HMAC-SHA256 | Hashing password aman + verifikasi token `timingSafeEqual` |
| **SQLite** | Parameterized Queries | Prepared statements (`?`) mencegah SQL injection |
