**Bahasa:** [English](../ui-and-offline.md) | **Bahasa Indonesia**

# Reactive UI, SSR & Offline-First Sync

`DjongJS` menghilangkan overhead Virtual DOM, dependency array `useEffect`, dan hydration mismatch.

---

## 1. Fine-Grained Signals (`signal`, `computed`, `effect`)

Signals bekerja identik di server (`djongjs`) maupun di browser (`/__djong/client.js`):

```js
import { signal, computed, effect } from '/__djong/client.js';

const count = signal(1);
const doubled = computed(() => count.value * 2);

effect(() => {
  document.getElementById('counter').textContent = `Doubled: ${doubled.value}`;
});

count.value = 5; // Otomatis memperbarui #counter menjadi "Doubled: 10"
```

---

## 2. Template `html` Anti-XSS & `raw()`

Render HTML dengan aman di server — seluruh nilai dinamis otomatis di-escape:

```js
import { html, raw } from 'djongjs';

app.get('/profile', (ctx) => {
  const username = '<script>alert("xss")</script>';
  ctx.page({
    title: 'Profil',
    body: html`
      <main>
        <h1>Halo, ${username}</h1>
        ${raw('<p class="badge">Terverifikasi</p>')}
      </main>
    `,
  });
});
```

---

## 3. Zero-Hydration SSR (`ctx.page`)

`ctx.page({ title, head, body, initialState, script })` merender dokumen HTML lengkap dan menyuntikkan `window.__DJONG_STATE__` secara aman tanpa proses hydration yang berat.

---

## 4. Offline-First RPC Queue (`callOffline` & `flushOfflineQueue`)

Jika pengguna sedang offline, mutasi RPC otomatis disimpan ke `localStorage` dan dikirim ulang saat koneksi kembali (`online`):

```js
import { callOffline, flushOfflineQueue } from '/__djong/client.js';

const res = await callOffline('todos.create', { title: 'Beli kopi' });
if (res.queued) {
  console.log('Disimpan offline — akan otomatis sync saat online!');
}
```
