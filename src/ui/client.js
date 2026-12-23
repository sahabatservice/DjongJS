/**
 * Browser-side runtime for DjongJS (served automatically at /__djong/client.js).
 * Provides signals, Zero-API RPC client, and realtime SSE subscriptions.
 */

let activeEffect = null;
let activeRoot = null;

/**
 * Creates a reactive client-side signal that tracks active `effect()` reads
 * and notifies subscribers when its value changes.
 *
 * @template T
 * @param {T} initialValue
 * @returns {{ value: T, peek(): T, subscribe(fn: () => void): () => void }}
 */
export function signal(initialValue) {
  let value = initialValue;
  const subscribers = new Set();

  return {
    get value() {
      // Register bidirectional link so effect cleanup can detach from this signal
      if (activeEffect) {
        subscribers.add(activeEffect);
        activeEffect._deps.add(subscribers);
      }
      return value;
    },
    set value(next) {
      // Use Object.is to avoid firing subscribers when NaN or identical primitives are reassigned
      if (Object.is(value, next)) return;
      value = next;
      // Snapshot subscribers so mutations during notification do not skip or loop
      for (const fn of [...subscribers]) fn();
    },
    peek() {
      return value;
    },
    subscribe(fn) {
      subscribers.add(fn);
      return () => subscribers.delete(fn);
    },
  };
}

/**
 * Runs `fn` immediately and re-executes whenever any tracked signal read inside `fn` changes.
 * Returns a cleanup callback that unsubscribes the effect from all dependencies.
 *
 * @param {() => void} fn
 * @returns {() => void}
 */
export function effect(fn) {
  const runner = () => {
    // Drop prior dependencies so conditional reads re-track cleanly on each run
    cleanup();
    const prev = activeEffect;
    activeEffect = runner;
    try {
      fn();
    } finally {
      // Always restore outer activeEffect even if fn() throws
      activeEffect = prev;
    }
  };
  runner._deps = new Set();

  function cleanup() {
    for (const subSet of runner._deps) {
      subSet.delete(runner);
    }
    runner._deps.clear();
  }

  runner();
  if (activeRoot) {
    activeRoot.push(cleanup);
  }
  return cleanup;
}

/**
 * Creates an isolated reactive disposal scope for effects created inside `fn`.
 *
 * @template T
 * @param {(dispose: () => void) => T} fn
 * @returns {T}
 */
export function createRoot(fn) {
  const disposers = [];
  const prevRoot = activeRoot;
  activeRoot = disposers;
  const dispose = () => {
    // Dispose effects in reverse registration order (LIFO)
    while (disposers.length) disposers.pop()();
  };
  try {
    return fn(dispose);
  } finally {
    activeRoot = prevRoot;
  }
}

/**
 * Creates a read-only derived signal that updates automatically when dependencies change.
 *
 * @template T
 * @param {() => T} fn
 * @returns {{ readonly value: T }}
 */
export function computed(fn) {
  const out = signal(undefined);
  effect(() => {
    out.value = fn();
  });
  return {
    get value() {
      return out.value;
    },
  };
}

/**
 * Returns the SSR-injected initial state object from `window.__DJONG_STATE__`.
 *
 * @returns {Record<string, any>}
 */
export function getInitialState() {
  return globalThis.__DJONG_STATE__ ?? {};
}

/**
 * Invokes a server-side DjongJS RPC action over HTTP POST and returns its `data` payload.
 * Throws an Error with the server validation or error message on failure.
 *
 * @param {string} actionName
 * @param {Record<string, any>} [payload]
 * @returns {Promise<any>}
 */
export async function call(actionName, payload = {}) {
  // Encode actionName to prevent path traversal or malformed URL segments
  const res = await fetch(`/__djong/rpc/${encodeURIComponent(actionName)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok || !data.ok) {
    const msg = data?.errors?.[0]?.message || data?.error || `RPC "${actionName}" failed`;
    throw new Error(msg);
  }
  return data.data;
}

let sharedSource = null;
const channelListeners = new Map();

/**
 * Subscribes to a server-sent events (SSE) channel on `/__djong/live` using a single shared EventSource.
 * Returns an unsubscribe function for this handler.
 *
 * @param {string} channel
 * @param {(data: any) => void} handler
 * @returns {() => boolean | undefined}
 */
export function live(channel, handler) {
  if (!sharedSource) {
    sharedSource = new EventSource('/__djong/live');
  }
  // Attach one underlying EventSource listener per channel and fan out locally
  if (!channelListeners.has(channel)) {
    channelListeners.set(channel, new Set());
    sharedSource.addEventListener(channel, (evt) => {
      const parsed = JSON.parse(evt.data);
      for (const fn of channelListeners.get(channel)) {
        fn(parsed);
      }
    });
  }
  channelListeners.get(channel).add(handler);
  return () => channelListeners.get(channel)?.delete(handler);
}

/**
 * Escapes HTML special characters (`&`, `<`, `>`, `"`, `'`) to mitigate XSS in client templates.
 *
 * @param {unknown} str
 * @returns {string}
 */
export function htmlEscape(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const OFFLINE_QUEUE_KEY = '__djong_offline_queue__';

/**
 * Safely reads and parses a JSON value from `localStorage`, returning `fallback` on SSR, access denial, or corrupt JSON.
 *
 * @param {string} key - Storage key.
 * @param {*} fallback - Value returned when the key is missing or unreadable.
 * @returns {*} Parsed JSON value or `fallback`.
 */
function readStorage(key, fallback) {
  try {
    const raw = globalThis.localStorage?.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

/**
 * Safely serializes and writes a JSON value to `localStorage`, ignoring quota or access errors.
 *
 * @param {string} key - Storage key.
 * @param {*} value - JSON-serializable value to persist.
 */
function writeStorage(key, value) {
  try {
    globalThis.localStorage?.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota errors
  }
}

/**
 * Offline-first mutation helper: executes RPC immediately if online,
 * or queues it in localStorage and auto-flushes when connectivity returns.
 */
export async function callOffline(actionName, payload = {}) {
  if (globalThis.navigator && globalThis.navigator.onLine === false) {
    const queue = readStorage(OFFLINE_QUEUE_KEY, []);
    queue.push({ actionName, payload, queuedAt: Date.now() });
    writeStorage(OFFLINE_QUEUE_KEY, queue);
    return { queued: true };
  }
  try {
    return await call(actionName, payload);
  } catch (err) {
    // fetch() rejects with TypeError on network failures; server/validation Errors are rethrown
    if (err?.name === 'TypeError') {
      const queue = readStorage(OFFLINE_QUEUE_KEY, []);
      queue.push({ actionName, payload, queuedAt: Date.now() });
      writeStorage(OFFLINE_QUEUE_KEY, queue);
      return { queued: true };
    }
    throw err;
  }
}

/**
 * Replays queued offline RPC mutations in FIFO order and retains any failed items for later retry.
 *
 * @returns {Promise<number>} Number of mutations successfully flushed.
 */
export async function flushOfflineQueue() {
  const queue = readStorage(OFFLINE_QUEUE_KEY, []);
  if (queue.length === 0) return 0;
  const remaining = [];
  let flushed = 0;
  for (const item of queue) {
    try {
      await call(item.actionName, item.payload);
      flushed += 1;
    } catch {
      // Keep failed items in queue so they can be retried on subsequent flushes
      remaining.push(item);
    }
  }
  writeStorage(OFFLINE_QUEUE_KEY, remaining);
  return flushed;
}

// Guard listener registration so this module can also be imported in non-DOM/SSR environments
if (typeof globalThis.addEventListener === 'function') {
  globalThis.addEventListener('online', () => {
    flushOfflineQueue().catch(() => {});
  });
}

/**
 * Lightweight reactive global store (replaces Zustand/Redux).
 */
export function createStore(initialState = {}, { persistKey } = {}) {
  const start = persistKey ? { ...initialState, ...readStorage(persistKey, {}) } : initialState;
  const state = signal(start);
  return {
    get state() {
      return state.value;
    },
    set(patch) {
      // Use peek() so calling set() inside an effect does not subscribe that effect to state
      const next = { ...state.peek(), ...(typeof patch === 'function' ? patch(state.peek()) : patch) };
      state.value = next;
      if (persistKey) writeStorage(persistKey, next);
      return next;
    },
    subscribe: (fn) => state.subscribe(fn),
  };
}

/**
 * Lightweight reactive client-side SPA router (replaces react-router for SPAs).
 */
export function createClientRouter(initialPath = '/') {
  const current = signal(globalThis.location?.pathname || initialPath);
  if (typeof globalThis.addEventListener === 'function') {
    // Keep reactive path synchronized with browser back/forward navigation
    globalThis.addEventListener('popstate', () => {
      current.value = globalThis.location.pathname;
    });
  }
  return {
    get path() {
      return current.value;
    },
    navigate(to) {
      if (globalThis.history?.pushState) {
        globalThis.history.pushState({}, '', to);
      }
      current.value = to;
    },
  };
}

/**
 * Declarative reactive DOM element builder (React/SolidJS ergonomics, zero VDOM).
 * Supports reactive function children `() => sig.value` and `onClick` style handlers.
 */
export function h(tag, props, ...children) {
  if (typeof tag === 'function') {
    return tag({ ...(props || {}), children });
  }
  const el = document.createElement(tag);

  if (props) {
    for (const [key, val] of Object.entries(props)) {
      if (key.startsWith('on') && typeof val === 'function') {
        el.addEventListener(key.slice(2).toLowerCase(), val);
      } else if (typeof val === 'function') {
        // Bind reactive attribute/class updates inside an effect
        effect(() => {
          const v = val();
          if (key === 'className' || key === 'class') el.className = v ?? '';
          else if (v === false || v === null || v === undefined) el.removeAttribute?.(key);
          else el.setAttribute(key, String(v));
        });
      } else if (key === 'className' || key === 'class') {
        el.className = val ?? '';
      } else if (val !== false && val !== null && val !== undefined) {
        el.setAttribute(key, String(val));
      }
    }
  }

  const appendChild = (child) => {
    if (child === null || child === undefined || child === false) return;
    if (Array.isArray(child)) {
      child.forEach(appendChild);
    } else if (typeof child === 'function') {
      // Bind reactive text via textContent (never innerHTML) to prevent XSS
      const node = document.createTextNode('');
      effect(() => {
        node.textContent = String(child() ?? '');
      });
      el.appendChild(node);
    } else if (typeof child === 'object' && child.nodeType) {
      el.appendChild(child);
    } else {
      el.appendChild(document.createTextNode(String(child)));
    }
  };

  children.forEach(appendChild);
  return el;
}

const mountedRoots = new WeakMap();

/**
 * Mounts a component function or DOM node into `target` inside a managed `createRoot` scope.
 * Disposes any previously mounted root on the same `target` to prevent leaked effects.
 *
 * @param {(() => Node) | Node} componentOrNode
 * @param {Element} target
 * @returns {Node}
 */
export function mount(componentOrNode, target) {
  // Tear down prior reactive subscriptions attached to this container before re-mounting
  const prevDispose = mountedRoots.get(target);
  if (prevDispose) prevDispose();

  let disposeRoot = null;
  const node = createRoot((dispose) => {
    disposeRoot = dispose;
    return typeof componentOrNode === 'function' ? componentOrNode() : componentOrNode;
  });

  mountedRoots.set(target, disposeRoot);
  target.innerHTML = '';
  target.appendChild(node);
  return node;
}

/**
 * Reactive RPC action hook (like React Query / Next.js useActionState).
 */
export function createAction(actionName, { offline = false } = {}) {
  const loading = signal(false);
  const error = signal(null);
  const data = signal(null);

  async function run(payload = {}) {
    loading.value = true;
    error.value = null;
    try {
      const res = offline ? await callOffline(actionName, payload) : await call(actionName, payload);
      data.value = res;
      return res;
    } catch (err) {
      error.value = err?.message || String(err);
      throw err;
    } finally {
      loading.value = false;
    }
  }

  return { loading, error, data, run };
}
