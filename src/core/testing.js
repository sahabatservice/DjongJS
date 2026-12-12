/**
 * Built-in Supertest-style HTTP & RPC Test Client for DjongJS.
 * Runs directly against `app.fetch(Request)` with zero TCP ports or external packages.
 *
 * @param {object} app - DjongJS application instance exposing `app.fetch(Request)`.
 * @param {string} [baseUrl] - Base origin used when constructing synthetic `Request` URLs.
 * @returns {{ request: Function, get: Function, post: Function, put: Function, delete: Function, rpc: Function }} In-memory HTTP/RPC test client.
 */
export function createTestClient(app, baseUrl = 'https://djong.test') {
  // Strip trailing slashes so relative paths always join with a single '/'.
  const cleanBase = baseUrl.replace(/\/+$/, '');

  async function request(method, path, opts = {}) {
    const url = `${cleanBase}${path.startsWith('/') ? path : `/${path}`}`;
    const headers = { ...(opts.headers || {}) };
    let body = opts.body;

    // Auto-serialize plain object payloads to JSON while preserving FormData and raw Buffers.
    if (body && typeof body === 'object' && !(body instanceof FormData) && !Buffer.isBuffer(body)) {
      headers['Content-Type'] = headers['Content-Type'] || 'application/json';
      body = JSON.stringify(body);
    }

    const res = await app.fetch(new Request(url, { method, headers, body }));
    const ct = res.headers.get('content-type') || '';
    // Parse JSON responses automatically based on Content-Type; fall back to plain text otherwise.
    const data = ct.includes('application/json') ? await res.json() : await res.text();
    return { status: res.status, headers: res.headers, data, ok: res.ok };
  }

  return {
    request,
    get: (path, opts) => request('GET', path, opts),
    post: (path, body, opts = {}) => request('POST', path, { ...opts, body }),
    put: (path, body, opts = {}) => request('PUT', path, { ...opts, body }),
    delete: (path, opts) => request('DELETE', path, opts),
    async rpc(actionName, payload = {}, opts = {}) {
      // Encode action names to handle namespaces or special characters safely in the RPC URL.
      return request('POST', `/__djong/rpc/${encodeURIComponent(actionName)}`, {
        ...opts,
        body: payload,
      });
    },
  };
}
