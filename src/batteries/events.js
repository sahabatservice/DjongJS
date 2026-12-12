/**
 * Zero-dependency Wildcard Event Bus & Pub/Sub for DjongJS.
 * Supports exact events ('user.created') and wildcard patterns ('user.*' or '*').
 */
export class DjongEvents {
  /**
   * Initializes an empty map of event patterns to subscriber sets.
   */
  constructor() {
    this.handlers = new Map();
  }

  /**
   * Subscribes a listener to an exact event name or wildcard pattern ('user.*' or '*').
   * Returns an unsubscribe function.
   */
  on(pattern, fn) {
    if (!this.handlers.has(pattern)) this.handlers.set(pattern, new Set());
    this.handlers.get(pattern).add(fn);
    return () => this.off(pattern, fn);
  }

  /**
   * Subscribes a one-time listener that automatically unsubscribes before running.
   */
  once(pattern, fn) {
    // Unsubscribe before invoking fn so re-entrant emits cannot fire it twice.
    const wrapper = (payload, eventName) => {
      this.off(pattern, wrapper);
      return fn(payload, eventName);
    };
    return this.on(pattern, wrapper);
  }

  /**
   * Removes a specific listener registered under the given pattern.
   */
  off(pattern, fn) {
    this.handlers.get(pattern)?.delete(fn);
  }

  /**
   * Checks whether a subscription pattern matches an emitted event name.
   */
  _match(pattern, eventName) {
    if (pattern === '*' || pattern === eventName) return true;
    // Strip trailing '*' to match namespace prefixes such as 'user.'.
    if (pattern.endsWith('.*')) {
      const prefix = pattern.slice(0, -1);
      return eventName.startsWith(prefix);
    }
    return false;
  }

  /**
   * Synchronously invokes all listeners matching eventName and returns the invocation count.
   */
  emit(eventName, payload) {
    let count = 0;
    for (const [pattern, subs] of this.handlers.entries()) {
      if (!this._match(pattern, eventName)) continue;
      // Iterate over a snapshot so listeners removed mid-emit (e.g., via once) do not affect traversal.
      for (const fn of [...subs]) {
        fn(payload, eventName);
        count += 1;
      }
    }
    return count;
  }

  /**
   * Sequentially awaits all matching listeners for eventName and collects their return values.
   */
  async emitAsync(eventName, payload) {
    const results = [];
    for (const [pattern, subs] of this.handlers.entries()) {
      if (!this._match(pattern, eventName)) continue;
      // Snapshot prevents mutation issues when one-time listeners unsubscribe during execution.
      for (const fn of [...subs]) {
        results.push(await fn(payload, eventName));
      }
    }
    return results;
  }
}
