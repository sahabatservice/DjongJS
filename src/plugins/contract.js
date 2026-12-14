export const DJONG_PLUGIN_CONTRACT_VERSION = 1;

function parseVersion(version) {
  const match = /^(\d+)\.(\d+)\.(\d+)(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/.exec(String(version));
  if (!match) return null;
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

function compareVersion(left, right) {
  for (let i = 0; i < 3; i += 1) {
    if (left[i] !== right[i]) return left[i] > right[i] ? 1 : -1;
  }
  return 0;
}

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
