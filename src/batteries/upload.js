import path from 'node:path';

/**
 * Zero-dependency Multipart Form-Data & URL-Encoded Body Parser for DjongJS.
 * Replaces external packages like `multer` or `busboy`.
 */

const DANGEROUS_FIELD_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/**
 * Strips directory components (preventing path traversal) and replaces unsafe filename characters.
 *
 * @param {string} name - Original uploaded filename.
 * @returns {string} Sanitized basename safe for filesystem storage.
 */
function sanitizeFilename(name) {
  const normalized = String(name || 'file').replace(/\0/g, '').replace(/\\/g, '/');
  const base = path.posix.basename(normalized).replace(/[^\w.\-]/g, '_');
  if (!base || base === '.' || base === '..' || /^\.+$/.test(base)) {
    return 'file';
  }
  return base;
}

/**
 * Parses a raw `multipart/form-data` buffer into text fields and uploaded file descriptors.
 *
 * @param {Buffer} buffer - Raw multipart request body buffer.
 * @param {string} boundary - Multipart boundary string extracted from `Content-Type`.
 * @param {number} [maxBytes=10485760] - Maximum allowed total payload size in bytes.
 * @param {number} [maxParts=50] - Maximum number of multipart sections allowed to prevent DoS.
 * @returns {{ fields: Record<string, string>, files: Array<{ field: string, filename: string, contentType: string, size: number, data: Buffer }> }} Parsed fields and files.
 */
export function parseMultipartBuffer(buffer, boundary, maxBytes = 10 * 1024 * 1024, maxParts = 50) {
  if (buffer.length > maxBytes) {
    throw Object.assign(new Error(`Upload exceeds limit of ${maxBytes} bytes`), { statusCode: 413 });
  }

  const fields = {};
  const files = [];
  const delim = Buffer.from(`--${boundary}`);
  let pos = buffer.indexOf(delim);
  let partCount = 0;

  while (pos !== -1) {
    partCount += 1;
    // Cap part count to guard against multipart-bomb payloads with many tiny fields.
    if (partCount > maxParts) {
      throw Object.assign(new Error(`Multipart request exceeds max parts limit (${maxParts})`), { statusCode: 413 });
    }
    const start = pos + delim.length;
    // RFC 2046 closing boundary is suffixed with `--`.
    if (buffer.slice(start, start + 2).toString('utf8') === '--') break;

    const headerStart = start + 2; // skip \r\n
    const headerEnd = buffer.indexOf(Buffer.from('\r\n\r\n'), headerStart);
    if (headerEnd === -1) break;

    const nextDelim = buffer.indexOf(delim, headerEnd + 4);
    if (nextDelim === -1) break;

    const headerStr = buffer.slice(headerStart, headerEnd).toString('utf8');
    const bodyBuf = buffer.slice(headerEnd + 4, nextDelim - 2); // strip trailing \r\n

    const nameMatch = headerStr.match(/name="([^"]+)"/);
    const fileMatch = headerStr.match(/filename="([^"]*)"/);
    const typeMatch = headerStr.match(/Content-Type:\s*([^\r\n]+)/i);

    const fieldName = nameMatch ? nameMatch[1] : 'field';
    // Browsers send `filename=""` when a file input is left unselected; treat empty filenames as fields.
    if (fileMatch && fileMatch[1] !== '') {
      files.push({
        field: fieldName,
        filename: sanitizeFilename(fileMatch[1]),
        contentType: typeMatch ? typeMatch[1].trim() : 'application/octet-stream',
        size: bodyBuf.length,
        data: bodyBuf,
      });
    } else if (!DANGEROUS_FIELD_KEYS.has(fieldName)) {
      fields[fieldName] = bodyBuf.toString('utf8');
    }

    pos = nextDelim;
  }

  return { fields, files };
}

/**
 * Streams and parses an incoming HTTP request body according to its `Content-Type` header.
 *
 * @param {import('node:http').IncomingMessage} req - Incoming HTTP request stream.
 * @param {number} [maxJsonBytes=1048576] - Size cap for JSON and URL-encoded bodies in bytes.
 * @param {number} [maxUploadBytes=10485760] - Size cap for `multipart/form-data` uploads in bytes.
 * @returns {Promise<{ kind: string, fields?: Record<string, string>, files?: Array<object>, raw?: string }>} Parsed body descriptor.
 */
export async function parseBodyByContentType(req, maxJsonBytes = 1024 * 1024, maxUploadBytes = 10 * 1024 * 1024) {
  const ct = String(req.headers?.['content-type'] || '').toLowerCase();
  const limit = ct.includes('multipart/form-data') ? maxUploadBytes : maxJsonBytes;

  const chunks = [];
  let total = 0;
  // Enforce byte limit incrementally while streaming so oversized payloads fail fast.
  for await (const chunk of req) {
    total += chunk.length;
    if (total > limit) {
      throw Object.assign(new Error(`Payload exceeds limit of ${limit} bytes`), { statusCode: 413 });
    }
    chunks.push(chunk);
  }
  const buffer = Buffer.concat(chunks);

  if (ct.includes('multipart/form-data')) {
    const bMatch = ct.match(/boundary=([^\s;]+)/i);
    if (!bMatch) throw Object.assign(new Error('Missing multipart boundary'), { statusCode: 400 });
    // Unquote boundary values wrapped in double quotes by some HTTP clients.
    const boundary = bMatch[1].replace(/^"|"$/g, '');
    const parsed = parseMultipartBuffer(buffer, boundary, maxUploadBytes);
    return { kind: 'multipart', ...parsed };
  }

  if (ct.includes('application/x-www-form-urlencoded')) {
    const params = new URLSearchParams(buffer.toString('utf8'));
    const fields = {};
    for (const [k, v] of params.entries()) {
      if (!DANGEROUS_FIELD_KEYS.has(k)) fields[k] = v;
    }
    return { kind: 'form', fields, files: [] };
  }

  const raw = buffer.toString('utf8').trim();
  return { kind: 'json', raw };
}
