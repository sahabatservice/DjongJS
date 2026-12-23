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

---

## Kontrol Keamanan Enterprise

Selain pengerasan HTTP dasar, `DjongJS` menyertakan lima kontrol keamanan tingkat enterprise yang dibangun murni di atas modul bawaan Node (`node:crypto` dan `node:net`).

### 1. Pelindung SSRF (`isSafeExternalUrl`)

Validasi URL eksternal (seperti target webhook atau endpoint dari pengguna) sebelum melakukan permintaan keluar dari server:

```js
import { isSafeExternalUrl } from 'djongjs';

isSafeExternalUrl('https://api.example.com/hook');      // true
isSafeExternalUrl('http://localhost:3000/admin');       // false
isSafeExternalUrl('http://10.0.0.5/internal');          // false (RFC1918)
isSafeExternalUrl('http://169.254.169.254/latest/');    // false (link-local / metadata cloud)
isSafeExternalUrl('http://[::1]/status');               // false (loopback/privat IPv6)
```

Hanya skema `http:` dan `https:` ke host publik yang diizinkan. Loopback (`127.0.0.0/8`, `::1`), `localhost` / `*.local`, jaringan privat RFC1918 (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`), metadata cloud link-local (`169.254.169.254` / `169.254.0.0/16`), serta rentang IPv6 privat/link-local/IPv4-mapped (`fc00::/7`, `fe80::/10`, `::ffff:0:0/96`) langsung ditolak.

### 2. CSP + Nonce Per-Permintaan & HSTS (`secureHeaders`)

Aktifkan `Content-Security-Policy` ketat dengan nonce kriptografis per permintaan (`ctx.cspNonce`) dan `Strict-Transport-Security` (HSTS):

```js
import { secureHeaders } from 'djongjs';

app.use(secureHeaders({
  csp: true,  // membuat ctx.cspNonce dan header Content-Security-Policy berbasis nonce
  hsts: true, // menetapkan Strict-Transport-Security: max-age=31536000; includeSubDomains
}));

app.get('/page', (ctx) => {
  ctx.html(`<script nonce="${ctx.cspNonce}">console.log('allowed');</script>`);
});
```

Anda juga dapat memberikan string kebijakan CSP kustom dengan placeholder `{nonce}` atau string direktif HSTS khusus.

### 3. Pencabutan Token (`jti`) & Penguncian Login Brute-Force (`DjongAuth`, `createLoginGuard`)

Setiap token dari `app.auth.signToken()` menyertakan klaim `jti` unik. Cabut token yang keluar atau terkompromi secara instan dan batasi percobaan login gagal berulang:

```js
// Pencabutan token dengan token penuh atau jti
const token = app.auth.signToken({ sub: 'user_1' }, 3600);
app.auth.revokeToken(token);          // verifyToken(token) berikutnya mengembalikan null
app.auth.isRevoked(jti);              // true

// Penguncian login brute-force (default: 5 percobaan, kunci 15 menit)
if (app.auth.isLockedOut(email)) {
  return ctx.json({ ok: false, error: 'Too many failed attempts' }, 429);
}
const state = app.auth.recordFailedLogin(email); // { attempts, locked, remainingAttempts, retryAfterMs }
app.auth.resetLoginAttempts(email);              // reset penghitung setelah login berhasil
```

Factory mandiri `createLoginGuard({ maxAttempts, lockoutMs })` juga diekspor untuk alur autentikasi kustom.

### 4. Redaksi Rahasia Otomatis (`redactSecrets`)

Mengkloning objek dan array secara rekursif sambil menyamarkan key sensitif (`password`, `secret`, `token`, `authorization`, `cookie`, `set-cookie`, `api_key`, `apikey`, `x-api-key`, `access_token`, `refresh_token`) menjadi `[REDACTED]` sebelum dicatat ke log atau telemetri:

```js
import { redactSecrets } from 'djongjs';

const safe = redactSecrets({
  user: 'alice',
  password: 'super-secret-password',
  headers: { authorization: 'Bearer tok_123', cookie: 'sid=abc' },
});
```

### 5. Webhook HMAC-SHA256 dengan Jendela Replay (`DjongWebhooks`)

Tandatangani, verifikasi, dan kirim webhook dengan tanda tangan HMAC-SHA256 bertimestamp, perbandingan constant-time, toleransi replay default 300 detik, dan validasi SSRF otomatis saat pengiriman keluar:

```js
import { DjongWebhooks } from 'djongjs';

const header = DjongWebhooks.sign(payload, secret); // "t=<unix>,v1=<hex>"
const valid = DjongWebhooks.verify(payload, header, secret, 300); // toleransi replay 300 detik

// Pengiriman keluar memvalidasi URL tujuan melalui isSafeExternalUrl() secara default
await DjongWebhooks.send('https://partner.example.com/webhooks', payload, secret);
```
