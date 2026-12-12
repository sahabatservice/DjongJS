/**
 * Zero-dependency Circuit Breaker for DjongJS (replaces `opossum`).
 * Prevents cascading failures when calling external APIs or databases.
 */
export class CircuitBreaker {
  /**
   * Creates a circuit breaker wrapping fn with failure threshold, reset cooldown, and optional fallback.
   */
  constructor(fn, options = {}) {
    this.fn = fn;
    this.failureThreshold = options.failureThreshold ?? 3;
    this.resetTimeoutMs = options.resetTimeoutMs ?? 5000;
    this.fallback = options.fallback ?? null;
    this.state = 'CLOSED';
    this.failures = 0;
    this.openedAt = 0;
  }

  /**
   * Executes the wrapped function, short-circuiting when OPEN and transitioning through HALF_OPEN after cooldown.
   */
  async exec(...args) {
    if (this.state === 'OPEN') {
      // Allow a single probe call once the cooldown period has elapsed.
      if (Date.now() - this.openedAt >= this.resetTimeoutMs) {
        this.state = 'HALF_OPEN';
      } else {
        if (this.fallback) return this.fallback(...args);
        throw Object.assign(new Error('Circuit breaker is OPEN'), { statusCode: 503 });
      }
    }

    try {
      const result = await this.fn(...args);
      // Reset failure counter and close the circuit on any successful execution.
      this.failures = 0;
      this.state = 'CLOSED';
      return result;
    } catch (err) {
      this.failures += 1;
      // Trip immediately if a HALF_OPEN probe fails or consecutive failures reach the threshold.
      if (this.failures >= this.failureThreshold || this.state === 'HALF_OPEN') {
        this.state = 'OPEN';
        this.openedAt = Date.now();
      }
      if (this.fallback) return this.fallback(...args);
      throw err;
    }
  }
}
