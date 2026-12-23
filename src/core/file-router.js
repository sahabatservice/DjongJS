import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const HTTP_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];

/**
 * Converts a relative route file path (e.g. `users/[id].js`) into a DjongJS Router pattern (e.g. `/users/:id`).
 *
 * @param {string} relPath - Path relative to the routes root directory.
 * @returns {string} Normalized URL route pattern.
 */
function fileToPattern(relPath) {
  const withoutExt = relPath.replace(/\.(js|mjs)$/, '');
  const segments = withoutExt.split(path.sep).filter(Boolean);

  const mapped = [];
  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    // Only treat 'index' as the directory root when it is the terminal segment.
    if (seg === 'index' && i === segments.length - 1) {
      continue;
    }
    const catchAll = seg.match(/^\[\.\.\.(.+)\]$/);
    if (catchAll) {
      // Catch-all consumes the rest of the path, so stop processing any remaining segments.
      mapped.push('*');
      break;
    }
    const dynamic = seg.match(/^\[(.+)\]$/);
    if (dynamic) {
      mapped.push(`:${dynamic[1]}`);
      continue;
    }
    mapped.push(seg);
  }

  return '/' + mapped.join('/');
}

/**
 * Recursively collects `.js` and `.mjs` route modules along with their paths relative to `baseDir`.
 *
 * @param {string} dir - Directory currently being traversed.
 * @param {string} [baseDir=dir] - Root routes directory used to compute relative paths.
 * @returns {Array<{ full: string, rel: string }>} Discovered route file entries.
 */
function walkFiles(dir, baseDir = dir) {
  if (!fs.existsSync(dir)) return [];
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(full, baseDir));
    } else if (entry.isFile() && /\.(js|mjs)$/.test(entry.name)) {
      results.push({ full, rel: path.relative(baseDir, full) });
    }
  }
  return results;
}

/**
 * Loads Next-style file-based routes from a directory into a JongApp instance.
 * Supports: index.js -> /, [id].js -> /:id, [...slug].js -> /*
 *
 * @param {object} app - DjongJS application instance exposing `app.router`.
 * @param {string} routesDir - Filesystem path to the directory containing route modules.
 * @returns {Promise<Array<{ method: string, pattern: string, file: string }>>} List of registered routes.
 */
export async function loadFileRoutes(app, routesDir) {
  // Sort deterministically so route registration order does not depend on filesystem readdir ordering.
  const files = walkFiles(routesDir).sort((a, b) => a.rel.localeCompare(b.rel));
  const loaded = [];

  for (const file of files) {
    const pattern = fileToPattern(file.rel);
    // Convert to a file:// URL so native ESM import() works across platforms including Windows drive paths.
    const mod = await import(pathToFileURL(file.full).href);

    let registered = false;
    for (const method of HTTP_METHODS) {
      if (typeof mod[method] === 'function') {
        app.router.add(method, pattern, mod[method]);
        loaded.push({ method, pattern, file: file.rel });
        registered = true;
      }
    }

    // Fall back to a GET page handler only when no explicit HTTP method exports were found.
    if (!registered && typeof (mod.page || mod.default) === 'function') {
      const handler = mod.page || mod.default;
      app.router.add('GET', pattern, handler);
      loaded.push({ method: 'GET', pattern, file: file.rel });
    }
  }

  return loaded;
}
