/**
 * Server-Side Rendering (SSR) helper for DjongJS.
 * Produces clean HTML with zero hydration mismatch and auto-wired client runtime.
 */

/**
 * Escapes HTML special characters (`&`, `<`, `>`, `"`, `'`) in a string to prevent XSS
 * when interpolating untrusted values into HTML text or quoted attributes.
 *
 * @param {unknown} str
 * @returns {string}
 */
export function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Wrapper marking a string as pre-sanitized HTML that should bypass escaping in `html` templates.
 */
class RawHtml {
  /**
   * Wraps a trusted HTML string so `html` template interpolation does not double-escape it.
   *
   * @param {unknown} value
   */
  constructor(value) {
    this.value = String(value);
  }
}

/**
 * Marks a string as trusted raw HTML inside `html` templates.
 */
export function raw(value) {
  return new RawHtml(value);
}

/**
 * XSS-safe tagged template literal for server & client HTML rendering.
 * Automatically escapes interpolated values unless wrapped in `raw()`.
 */
export function html(strings, ...values) {
  let out = '';
  for (let i = 0; i < strings.length; i++) {
    out += strings[i];
    if (i < values.length) {
      const val = values[i];
      if (val instanceof RawHtml) {
        out += val.value;
      } else if (Array.isArray(val)) {
        // Escape each array item individually unless it is already a RawHtml instance
        out += val.map((v) => (v instanceof RawHtml ? v.value : escapeHtml(v))).join('');
      } else if (val !== null && val !== undefined && val !== false) {
        // Omit null, undefined, and false so conditional expressions render nothing
        out += escapeHtml(val);
      }
    }
  }
  return new RawHtml(out);
}

/**
 * Renders a complete HTML5 document with serialized SSR initial state and optional module script.
 *
 * @param {object} options
 * @param {string} [options.title] - Document title (HTML-escaped).
 * @param {string|RawHtml} [options.body] - Main body HTML or `html` template result.
 * @param {Record<string, unknown>} [options.initialState] - State exposed as `window.__DJONG_STATE__`.
 * @param {string|RawHtml} [options.head] - Extra `<head>` HTML or `html` template result.
 * @param {string} [options.script] - Inline `<script type="module">` source code.
 * @returns {string}
 */
export function renderPage({ title = 'DjongJS App', body = '', initialState = {}, head = '', script = '' }) {
  // Escape '<', '>', and Unicode line separators so serialized JSON cannot break out of the script tag
  const safeState = JSON.stringify(initialState)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
  const bodyHtml = body instanceof RawHtml ? body.value : String(body);
  const headHtml = head instanceof RawHtml ? head.value : String(head);
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
  <title>${escapeHtml(title)}</title>
  ${headHtml}
</head>
<body>
  ${bodyHtml}
  <script>window.__DJONG_STATE__ = ${safeState};</script>
  ${script ? `<script type="module">\n${script}\n</script>` : ''}
</body>
</html>`;
}
