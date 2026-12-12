/**
 * Fine-grained reactive signals for DjongJS (isomorphic: works on server & browser).
 * Supports automatic dependency tracking, effect() disposal, and createRoot() scopes.
 */

let activeEffect = null;
let activeRoot = null;

/**
 * Creates a reactive state container that tracks readers during `effect()` runs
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
      // Link this signal and the running effect bidirectionally so cleanup can unlink later
      if (activeEffect) {
        subscribers.add(activeEffect);
        activeEffect._deps.add(subscribers);
      }
      return value;
    },
    set value(next) {
      // Use Object.is so NaN === NaN does not trigger redundant updates
      if (Object.is(value, next)) return;
      value = next;
      // Iterate over a snapshot because effects may re-subscribe or unsubscribe during execution
      for (const fn of [...subscribers]) {
        fn();
      }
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
 * Runs `fn` immediately and re-runs it whenever any signal read inside `fn` updates.
 * Returns a disposer function that detaches all tracked dependencies.
 *
 * @param {() => void} fn
 * @returns {() => void}
 */
export function effect(fn) {
  const runner = () => {
    // Clear stale dependencies before re-executing so conditional branches stay accurate
    cleanup();
    const prev = activeEffect;
    activeEffect = runner;
    try {
      fn();
    } finally {
      // Restore outer effect even if `fn` throws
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
 * Creates an isolated disposal scope for effects created synchronously inside `fn`.
 * Passes a `dispose()` callback to `fn` that tears down all collected effects in LIFO order.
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
    // Dispose in reverse creation order (LIFO)
    while (disposers.length) {
      const d = disposers.pop();
      d();
    }
  };
  try {
    return fn(dispose);
  } finally {
    activeRoot = prevRoot;
  }
}

/**
 * Creates a read-only derived reactive value computed from `fn`.
 * Mirrors `signal`'s `value`, `peek()`, and `subscribe()` interface.
 *
 * @template T
 * @param {() => T} fn
 * @returns {{ readonly value: T, peek(): T, subscribe(fnSub: () => void): () => void }}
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
    peek() {
      return out.peek();
    },
    subscribe(fnSub) {
      return out.subscribe(fnSub);
    },
  };
}
