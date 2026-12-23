export const DJONG_PLUGIN_CONTRACT_VERSION = 1;

/**
 * Parses a semantic version string (`major.minor.patch`) into a numeric triple.
 *
 * @param {string} version - SemVer string (prerelease/build metadata ignored for core comparison).
 * @returns {[number, number, number] | null} Numeric `[major, minor, patch]` tuple, or `null` if invalid.
 */
function parseVersion(version) {
  const match = /^(\d+)\.(\d+)\.(\d+)(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/.exec(String(version));
  if (!match) return null;
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

/**
 * Compares two parsed `[major, minor, patch]` semantic version tuples.
 *
 * @param {[number, number, number]} left - Left version tuple.
 * @param {[number, number, number]} right - Right version tuple.
 * @returns {-1 | 0 | 1} `-1` if `left < right`, `1` if `left > right`, or `0` if equal.
 */
function compareVersion(left, right) {
  for (let i = 0; i < 3; i += 1) {
    if (left[i] !== right[i]) return left[i] > right[i] ? 1 : -1;
  }
  return 0;
}

/**
 * Checks whether a DjongJS semantic version satisfies a compatibility range (`*`, exact, `^x.y.z`, or comparator clauses).
 *
 * @param {string} version - Current DjongJS version string.
 * @param {string} [range='*'] - SemVer compatibility constraint declared by a plugin.
 * @returns {boolean} `true` if `version` satisfies `range`.
 * @throws {Error} When `version` or `range` is malformed.
 */
export function satisfiesDjongVersion(version, range) {
  const current = parseVersion(version);
  if (!current) throw new Error(`Invalid DjongJS version: "${version}"`);
  if (!range || range === '*') return true;

  const raw = String(range).trim();
  if (/^\d+\.\d+\.\d+$/.test(raw)) {
    return compareVersion(current, parseVersion(raw)) === 0;
  }

  if (/^\^[\d]+\.[\d]+\.[\d]+$/.test(raw)) {
    const minimum = parseVersion(raw.slice(1));
    const upper = minimum[0] === 0
      ? (minimum[1] === 0
        ? [0, 0, minimum[2] + 1]
        : [0, minimum[1] + 1, 0])
      : [minimum[0] + 1, 0, 0];
    return compareVersion(current, minimum) >= 0 && compareVersion(current, upper) < 0;
  }

  const clauses = raw.split(/\s+/).filter(Boolean);
  for (const clause of clauses) {
    const match = /^([<>=]+)?\s*(\d+\.\d+\.\d+)$/.exec(clause);
    if (!match) throw new Error(`Invalid DjongJS compatibility range: "${range}"`);
    const operator = match[1] || '=';
    const target = parseVersion(match[2]);
    const comparison = compareVersion(current, target);
    if (
      (operator === '=' && comparison !== 0) ||
      (operator === '>' && comparison <= 0) ||
      (operator === '>=' && comparison < 0) ||
      (operator === '<' && comparison >= 0) ||
      (operator === '<=' && comparison > 0)
    ) {
      return false;
    }
  }
  return true;
}

/**
 * Validates and freezes a DjongJS plugin definition conforming to the plugin contract.
 *
 * @param {{ name: string, setup: Function, teardown?: Function, compatibility?: string, builtIn?: boolean }} definition - Plugin descriptor.
 * @returns {Readonly<{ contractVersion: number, compatibility: string, name: string, setup: Function, teardown?: Function, builtIn: boolean }>} Frozen plugin contract object.
 * @throws {Error} When required plugin contract fields are missing or have invalid types.
 */
export function definePlugin(definition) {
  if (!definition || typeof definition !== 'object') {
    throw new Error('Plugin contract requires an object definition');
  }
  if (typeof definition.name !== 'string' || !definition.name.trim()) {
    throw new Error('Plugin contract requires a non-empty name');
  }
  if (typeof definition.setup !== 'function') {
    throw new Error(`Plugin "${definition.name}" requires a setup(app, options) function`);
  }
  if (definition.teardown != null && typeof definition.teardown !== 'function') {
    throw new Error(`Plugin "${definition.name}" teardown must be a function`);
  }

  return Object.freeze({
    contractVersion: DJONG_PLUGIN_CONTRACT_VERSION,
    compatibility: definition.compatibility ?? '*',
    name: definition.name,
    setup: definition.setup,
    teardown: definition.teardown,
    builtIn: Boolean(definition.builtIn),
  });
}
