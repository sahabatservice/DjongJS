import fs from 'node:fs';
import path from 'node:path';

/**
 * Zero-dependency .env loader & validated config helper for DjongJS.
 * Replaces `dotenv` + `envalid`.
 *
 * @param {string} [filePath=path.resolve(process.cwd(), '.env')] - Path to the `.env` file to parse.
 * @param {boolean} [override=false] - Whether loaded values overwrite existing `process.env` keys.
 * @returns {Record<string, string>} Map of key-value pairs parsed from the `.env` file.
 */
export function loadEnv(filePath = path.resolve(process.cwd(), '.env'), override = false) {
  // Missing .env files are ignored so deployments using native env vars work without a file.
  if (!fs.existsSync(filePath)) return {};
  const content = fs.readFileSync(filePath, 'utf8');
  const loaded = {};

  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    // Split only on the first '=' so values containing '=' (e.g., base64 or URLs) stay intact.
    const eqIdx = line.indexOf('=');
    if (eqIdx === -1) continue;

    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    // Strip matching surrounding single or double quotes.
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }

    loaded[key] = val;
    // Preserve already-set host environment variables unless override is explicitly enabled.
    if (override || process.env[key] === undefined) {
      process.env[key] = val;
    }
  }

  return loaded;
}

/**
 * Validates environment or config values against a DjongJS schema and returns a frozen config object.
 *
 * @param {Object} schema - DjongJS schema exposing `parse(source)`.
 * @param {Object} [source=process.env] - Source object containing raw configuration values.
 * @returns {Readonly<Object>} Frozen validated configuration object.
 * @throws {Error} When schema validation fails, listing each invalid path and message.
 */
export function defineConfig(schema, source = process.env) {
  const res = schema.parse(source);
  if (!res.ok) {
    const details = res.errors.map((e) => `${e.path}: ${e.message}`).join('; ');
    throw new Error(`Invalid configuration: ${details}`);
  }
  // Freeze the resolved config to prevent accidental runtime mutation.
  return Object.freeze(res.value);
}
