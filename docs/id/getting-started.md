**Bahasa:** [English](../getting-started.md) | **Bahasa Indonesia**

# Memulai dengan DjongJS

[![npm](https://img.shields.io/npm/v/djongjs?style=flat-square&color=CB3837)](https://www.npmjs.com/package/djongjs)

`DjongJS` adalah framework JavaScript full-stack reaktif yang zero-dependency dan batteries-included, dibangun untuk **Node.js >= 22.0.0**.

## Kebutuhan Sistem

- **Node.js 22.0.0 atau lebih baru** (memanfaatkan `fetch`, `node:crypto`, `node:test`, `node:sqlite`, dan `--watch` bawaan).
- **0 external dependencies** — tidak ada `node_modules` yang membengkak.

## Instalasi

Pasang `djongjs` dari [npm](https://www.npmjs.com/package/djongjs) atau buat aplikasi baru secara langsung:

```bash
npm install djongjs
```

```bash
npx create-djong my-app --lang js
```

---

## 1. Membuat Proyek Baru

```bash
node ./bin/djong.js create my-app
cd my-app
```

Struktur proyek yang dihasilkan:

```text
my-app/
├── app.js          # Entry point aplikasi (server, middleware, route loader)
├── package.json    # Metadata & scripts proyek
└── routes/
    └── index.js    # Halaman utama (GET /)
```

---

## 2. Menjalankan Mode Development

```bash
node ./bin/djong.js dev app.js
```

`djong dev` memakai mode `--watch` bawaan Node sehingga perubahan pada route, action, atau server akan otomatis me-restart server.

---

## 3. Referensi CLI

| Perintah | Deskripsi | Contoh |
| --- | --- | --- |
| `djong create <dir>` | Membuat proyek DjongJS baru | `djong create blog-app` |
| `djong dev <entry>` | Menjalankan dev server dengan hot file watching | `djong dev app.js` |
| `djong start <entry>` | Menjalankan server produksi (`DJONG_ENV=production`) | `djong start app.js` |
| `djong routes <entry>` | Menampilkan semua route, RPC action, dan cron terdaftar | `djong routes app.js` |
| `djong codegen <entry>` | Membuat file `djong.d.ts` otomatis dari skema RPC | `djong codegen app.js` |
| `djong make:route <name>` | Generate file route baru di `./routes/` | `djong make:route users` |
| `djong make:model <name>` | Generate model SQLite di `./models/` | `djong make:model user` |
| `djong make:controller <name>` | Generate controller REST di `./controllers/` | `djong make:controller user` |
| `djong make:view <name>` | Generate view anti-XSS di `./views/` | `djong make:view home` |
| `djong make:module <name>` | Generate modul plug/unplug di `./modules/` | `djong make:module blog` |
| `djong make:middleware <n>` | Generate middleware baru di `./middlewares/` | `djong make:middleware auth` |
| `djong make:plugin <name>` | Generate plugin baru di `./plugins/` | `djong make:plugin audit` |
| `djong make:test <name>` | Generate file test baru di `./tests/` | `djong make:test users` |
| `djong build:docs` | Build situs docs statis & playground untuk GitHub Pages | `djong build:docs` |
| `djong secret [bytes]` | Generate secret hex aman untuk `DJONG_SECRET` | `djong secret 32` |
| `djong doctor [entry]` | Cek versi Node, `DJONG_SECRET`, dan status app | `djong doctor app.js` |
| `djong info` | Tampilkan info Node.js, OS, dan CPU | `djong info` |
| `djong test` | Menjalankan seluruh test `tests/*.test.js` via `node --test` | `djong test` |

---

## 4. Endpoint Diagnostik Bawaan

Setiap instance `DjongApp` otomatis menyediakan:

- `GET /__djong/health` — Mengembalikan nama app, uptime, daftar route, RPC action, dan cron job dalam format JSON.
- `GET /__djong/docs` — Explorer API & RPC interaktif bawaan di browser.
- `GET /__djong/client.js` — Runtime browser zero-dependency (`signal`, `computed`, `effect`, `call`, `callOffline`, `live`).
- `GET /__djong/live` — Stream Server-Sent Events (SSE) untuk update realtime.
- `POST /__djong/rpc/:actionName` — Endpoint otomatis untuk seluruh handler `app.action()`.

---

## Instalasi Berdasarkan Sistem Operasi

### Windows (PowerShell)
```powershell
winget install OpenJS.NodeJS.LTS
git clone https://github.com/sahabatservice/DjongJS.git
cd DjongJS
node ./bin/djong.js doctor
node ./bin/djong.js test
```

### macOS (Homebrew)
```bash
brew install node@22
git clone https://github.com/sahabatservice/DjongJS.git
cd DjongJS
node ./bin/djong.js doctor
node ./bin/djong.js test
```

### Linux (Ubuntu / Debian)
```bash
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt-get install -y nodejs git
git clone https://github.com/sahabatservice/DjongJS.git
cd DjongJS
node ./bin/djong.js doctor
node ./bin/djong.js test
```
