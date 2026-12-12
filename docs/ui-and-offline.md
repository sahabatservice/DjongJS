**Languages:** **English** | [Bahasa Indonesia](./id/ui-and-offline.md)

# Reactive UI, SSR & Offline-First Sync

`DjongJS` eliminates Virtual DOM overhead, `useEffect` dependency arrays, and React hydration mismatches.

---

## 1. Fine-Grained Signals (`signal`, `computed`, `effect`)

Signals work identically on the server (`djongjs`) and in the browser (`/__djong/client.js`):

```js
import { signal, computed, effect } from '/__djong/client.js';

const count = signal(1);
const doubled = computed(() => count.value * 2);

effect(() => {
  document.getElementById('counter').textContent = `Doubled: ${doubled.value}`;
});

count.value = 5; // Automatically updates #counter to "Doubled: 10"
```

- **No dependency array**: `effect` automatically tracks any `.value` read during execution.
- **Equality guard**: Setting a signal to the same value (`Object.is`) does not re-run subscribers.
- **`peek()`**: Read `sig.peek()` without subscribing inside an `effect`.

---

## 2. XSS-Safe `html` Tagged Templates & `raw()`

Render HTML safely on the server with automatic escaping:

```js
import { html, raw } from 'djongjs';

app.get('/profile', (ctx) => {
  const username = '<script>alert("xss")</script>';
  ctx.page({
    title: 'Profile',
    body: html`
      <main>
        <h1>Hello, ${username}</h1>
        ${raw('<p class="badge">Verified</p>')}
      </main>
    `,
  });
});
```

- Interpolated strings, numbers, and arrays are **automatically HTML-escaped**.
- Use `raw(trustedHtml)` only when you explicitly want to embed trusted HTML.

---

## 3. Zero-Hydration SSR (`ctx.page`)

`ctx.page({ title, head, body, initialState, script })` renders a complete HTML document and injects `window.__DJONG_STATE__` safely:

```js
app.get('/', (ctx) => {
  ctx.page({
    title: 'Live Dashboard',
    initialState: { items: ctx.db.collection('items').find() },
    body: `<ul id="list"></ul>`,
    script: `
      import { signal, effect, live, getInitialState, htmlEscape } from '/__djong/client.js';

      const items = signal(getInitialState().items);

      effect(() => {
        document.getElementById('list').innerHTML = items.value
          .map((item) => \`<li>\${htmlEscape(item.name)}</li>\`)
          .join('');
      });

      live('items:updated', (next) => {
        items.value = next;
      });
    `,
  });
});
```

---

## 4. Offline-First RPC Queue (`callOffline` & `flushOfflineQueue`)

Unlike React or Next.js, `DjongJS` includes built-in offline mutation queueing in `/__djong/client.js`:

```js
import { callOffline, flushOfflineQueue } from '/__djong/client.js';

// If the user is offline, the mutation is saved in localStorage
// and automatically flushed when the browser fires the 'online' event.
const res = await callOffline('todos.create', { title: 'Buy coffee' });

if (res.queued) {
  console.log('Saved offline — will sync automatically when back online!');
}

// Or manually trigger a flush:
await flushOfflineQueue();
```
