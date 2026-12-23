import fs from 'node:fs';
import path from 'node:path';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
};

/**
 * Zero-dependency static file middleware with path-traversal protection.
 *
 * @param {string} urlPrefix - URL path prefix under which static files are served (e.g., `/public` or `/`).
 * @param {string} rootDir - Local filesystem directory containing static assets.
 * @returns {(ctx: object, next: Function) => Promise<void>} DjongJS middleware function.
 */
export function serveStatic(urlPrefix, rootDir) {
  const normalizedPrefix = urlPrefix === '/' ? '/' : urlPrefix.replace(/\/+$/, '');
  const resolvedRoot = path.resolve(rootDir);

  return async (ctx, next) => {
    // Only handle read-only static asset methods; pass others to downstream handlers.
    if (ctx.req.method !== 'GET' && ctx.req.method !== 'HEAD') {
      return next();
    }

    const rawPath = (ctx.req.url || '/').split('?')[0];
    let pathname;
    try {
      pathname = decodeURIComponent(rawPath);
    } catch {
      // Reject malformed percent-encoding (e.g., `%E0%A4%A`) rather than falling through.
      ctx.json({ ok: false, error: 'Bad Request' }, 400);
      return;
    }

    if (pathname.includes('\0')) {
      ctx.json({ ok: false, error: 'Bad Request' }, 400);
      return;
    }

    // Require an exact prefix or segment boundary so `/pub` does not match `/public`.
    if (normalizedPrefix !== '/' && !pathname.startsWith(normalizedPrefix + '/') && pathname !== normalizedPrefix) {
      return next();
    }

    const rel = normalizedPrefix === '/'
      ? pathname.slice(1)
      : pathname.slice(normalizedPrefix.length).replace(/^\/+/, '');

    if (!rel) return next();

    // Normalize backslashes so traversal attempts behave identically on Linux, macOS, and Windows
    const safeRel = rel.replace(/\\/g, '/');
    const filePath = path.resolve(resolvedRoot, ...safeRel.split('/'));
    // Append path.sep to prevent sibling-directory prefix bypasses (e.g., `/root-secret` matching `/root`).
    if (!filePath.startsWith(resolvedRoot + path.sep) && filePath !== resolvedRoot) {
      ctx.json({ ok: false, error: 'Forbidden' }, 403);
      return;
    }

    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      return next();
    }

    // Resolve symlinks to ensure a symlink inside rootDir cannot escape the static root.
    const realRoot = fs.realpathSync(resolvedRoot);
    const realFile = fs.realpathSync(filePath);
    if (!realFile.startsWith(realRoot + path.sep) && realFile !== realRoot) {
      ctx.json({ ok: false, error: 'Forbidden' }, 403);
      return;
    }

    const ext = path.extname(realFile).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    const data = fs.readFileSync(realFile);

    ctx.res.writeHead(200, {
      'Content-Type': contentType,
      'Content-Length': data.length,
      'Cache-Control': 'public, max-age=300',
    });
    // Omit body bytes for HEAD requests while preserving Content-Length and headers.
    ctx.res.end(ctx.req.method === 'HEAD' ? undefined : data);
  };
}
