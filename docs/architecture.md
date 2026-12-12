**Languages:** **English** | [Bahasa Indonesia](./id/architecture.md)

# Architecture & Internals

Understanding how `DjongJS` achieves **0 external dependencies**, **~2.8 KB gzipped client runtime**, and **lazy memory allocation**.

---

## 1. Request Lifecycle

```mermaid
flowchart TD
  Req["Incoming HTTP / Fetch Request"] --> BuiltIn{"Built-in Endpoint?"}
  BuiltIn -- "/__djong/client.js" --> Gzip["Cached Gzipped Browser Runtime (~2.8 KB)"]
  BuiltIn -- "/__djong/live" --> SSE["LiveHub SSE Stream"]
  BuiltIn -- "/__djong/docs" --> Docs["Interactive API & RPC Explorer"]
  BuiltIn -- "/__djong/health" --> Health["Health & Introspection JSON"]
  BuiltIn -- "/__djong/rpc/:name" --> RPC["Read JSON (maxBodyBytes + sanitizeJson) -> s.* Validate -> Action Handler"]
  BuiltIn -- "No" --> MW["Middleware Pipeline (Security, CSRF, CORS, RateLimit, Static, Logger)"]
  MW --> Router["Segment / File-Based Router Match"]
  Router --> Handler["Route Handler (Lazy ctx getters) -> JSON / HTML / SSR Page"]
```

---

## 2. Lazy Battery Initialization

In `DjongApp` and `ctx`, heavy subsystems (`db`, `dbs`, `live`, `auth`, `jobs`, `ai`, `i18n`, `cache`) are **not** instantiated at startup. They are created on first access via JavaScript getters, keeping baseline memory minimal for simple services and edge deployments.

---

## 3. Zero-Hydration SSR + Fine-Grained Signals

1. The server renders HTML directly via `html\`...\`` and `ctx.page()`, embedding initial state safely in `window.__DJONG_STATE__`.
2. The browser loads `/__djong/client.js` (cached in-memory + gzipped at **~2,876 bytes**).
3. `signal()`, `computed()`, and `effect()` update only the exact DOM nodes bound to changed state—no Virtual DOM diffing and no full-tree hydration.
