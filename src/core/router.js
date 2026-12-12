/**
 * Zero-dependency HTTP Router for DjongJS with segment matching & params.
 */

/**
 * Segment-based HTTP router supporting static paths, `:param` segments, and `*` catch-all routes.
 */
export class Router {
  /**
   * Initializes an empty route table.
   */
  constructor() {
    this.routes = [];
  }

  /**
   * Registers a route handler for an HTTP method and URL pattern.
   *
   * @param {string} method - HTTP method name (or `'ALL'` to match any method).
   * @param {string} pattern - Route pattern such as `'/'`, `'/users/:id'`, or `'/files/*'`.
   * @param {Function} handler - Handler function invoked when the route matches.
   */
  add(method, pattern, handler) {
    // Strip trailing slashes except for the root path '/' so '/users/' and '/users' normalize identically.
    const normalized = pattern === '/' ? '/' : pattern.replace(/\/+$/, '');
    const segments = normalized === '/' ? [] : normalized.split('/').filter(Boolean);
    this.routes.push({
      method: method.toUpperCase(),
      pattern: normalized,
      segments,
      handler,
    });
  }

  /**
   * Matches an incoming HTTP method and pathname against registered routes in registration order.
   *
   * @param {string} method - Incoming HTTP request method.
   * @param {string} pathname - URL pathname to match.
   * @returns {{ handler: Function, params: Record<string, string> } | null} Match result or `null` if unmatched.
   */
  match(method, pathname) {
    const upper = method.toUpperCase();
    // Normalize trailing slashes identically to `add()` so lookup matches registration.
    const normalized = pathname === '/' ? '/' : pathname.replace(/\/+$/, '');
    const parts = normalized === '/' ? [] : normalized.split('/').filter(Boolean);

    for (const route of this.routes) {
      if (route.method !== upper && route.method !== 'ALL') continue;

      const params = {};
      let matched = true;

      // Fast-path root '/' matching when both route and request have zero segments.
      if (route.segments.length === 0 && parts.length === 0) {
        return { handler: route.handler, params };
      }

      for (let i = 0; i < route.segments.length; i++) {
        const seg = route.segments[i];
        // Catch-all '*' captures all remaining segments and stops further segment checks.
        if (seg === '*') {
          params['*'] = parts.slice(i).join('/');
          return { handler: route.handler, params };
        }
        if (i >= parts.length) {
          matched = false;
          break;
        }
        if (seg.startsWith(':')) {
          params[seg.slice(1)] = decodeURIComponent(parts[i]);
        } else if (seg !== parts[i]) {
          matched = false;
          break;
        }
      }

      // Require exact segment count match when no wildcard '*' terminated early.
      if (matched && route.segments.length === parts.length) {
        return { handler: route.handler, params };
      }
    }

    return null;
  }

  /**
   * Returns a shallow summary of all registered routes.
   *
   * @returns {Array<{ method: string, pattern: string }>} Registered method and pattern pairs.
   */
  list() {
    return this.routes.map((r) => ({ method: r.method, pattern: r.pattern }));
  }
}
