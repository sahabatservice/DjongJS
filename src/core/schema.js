/**
 * Built-in zero-dependency schema validator for DjongJS.
 * Replaces external validation libraries like Zod/Yup for RPC & API inputs.
 */

/**
 * Base immutable schema validator supporting optionality, defaults, and refinement checks.
 */
class SchemaType {
  /**
   * Creates a base schema wrapper around a type validator function.
   *
   * @param {(val: unknown, path: string) => { ok: boolean, value?: unknown, errors?: Array<{ path: string, message: string }> }} validator - Core type validator.
   * @param {object} [meta] - Serializable schema descriptor metadata used for docs, MCP, and codegen.
   */
  constructor(validator, meta = { type: 'any' }) {
    this._validator = validator;
    this._meta = meta;
    this._optional = false;
    this._default = undefined;
    this._hasDefault = false;
    this._checks = [];
  }

  /**
   * Returns metadata describing this schema for type generation and introspection.
   *
   * @returns {object} Schema descriptor object.
   */
  describe() {
    return {
      ...this._meta,
      optional: this._optional,
      hasDefault: this._hasDefault,
    };
  }

  /**
   * Marks the schema as optional, allowing `undefined` or `null` inputs.
   *
   * @returns {SchemaType} Cloned schema instance with optional flag enabled.
   */
  optional() {
    const clone = this._clone();
    clone._optional = true;
    return clone;
  }

  /**
   * Supplies a fallback value or factory when input is `undefined` or `null`.
   *
   * @param {unknown | (() => unknown)} val - Default value or lazy factory function.
   * @returns {SchemaType} Cloned schema instance with default configured.
   */
  default(val) {
    const clone = this._clone();
    // Inputs with defaults must also be treated as optional during object-shape introspection.
    clone._optional = true;
    clone._default = val;
    clone._hasDefault = true;
    return clone;
  }

  /**
   * Creates an independent copy of this schema so modifier chaining never mutates the original.
   *
   * @returns {SchemaType} Cloned schema instance.
   */
  _clone() {
    const copy = new SchemaType(this._validator, this._meta);
    copy._optional = this._optional;
    copy._default = this._default;
    copy._hasDefault = this._hasDefault;
    copy._checks = [...this._checks];
    return copy;
  }

  /**
   * Appends a refinement predicate to a cloned schema instance.
   *
   * @param {(value: any) => boolean} fn - Predicate run after base type validation succeeds.
   * @param {string} message - Error message reported if the predicate returns false.
   * @returns {SchemaType} Cloned schema instance with the added check.
   */
  _addCheck(fn, message) {
    const clone = this._clone();
    clone._checks.push({ fn, message });
    return clone;
  }

  /**
   * Validates and optionally coerces an input value against this schema.
   *
   * @param {unknown} input - Value to validate.
   * @param {string} [path] - Dot/bracket path prefix for error reporting.
   * @returns {{ ok: true, value: unknown } | { ok: false, errors: Array<{ path: string, message: string }> }} Parse result.
   */
  parse(input, path = 'input') {
    if (input === undefined || input === null) {
      if (this._hasDefault) {
        // Support factory defaults (e.g. () => []) to avoid sharing mutable default references.
        const val = typeof this._default === 'function' ? this._default() : this._default;
        return { ok: true, value: val };
      }
      if (this._optional) {
        return { ok: true, value: undefined };
      }
      return { ok: false, errors: [{ path, message: 'Value is required' }] };
    }

    const base = this._validator(input, path);
    if (!base.ok) return base;

    for (const check of this._checks) {
      if (!check.fn(base.value)) {
        return { ok: false, errors: [{ path, message: check.message }] };
      }
    }
    return base;
  }
}

/**
 * Schema validator for string values with length, non-empty, and email constraints.
 */
class StringSchema extends SchemaType {
  /**
   * Creates a string schema validator.
   */
  constructor() {
    super((val, path) => {
      if (typeof val !== 'string') {
        return { ok: false, errors: [{ path, message: `Expected string, got ${typeof val}` }] };
      }
      return { ok: true, value: val };
    }, { type: 'string' });
  }

  /**
   * Preserves `StringSchema` prototype methods when chaining modifiers.
   *
   * @returns {StringSchema} Cloned string schema instance.
   */
  _clone() {
    const copy = new StringSchema();
    copy._optional = this._optional;
    copy._default = this._default;
    copy._hasDefault = this._hasDefault;
    copy._checks = [...this._checks];
    return copy;
  }

  /**
   * Requires the string length to be at least `n` characters.
   *
   * @param {number} n - Minimum character length.
   * @returns {StringSchema} Cloned string schema with minimum length check.
   */
  min(n) {
    return this._addCheck((v) => v.length >= n, `Must be at least ${n} characters`);
  }

  /**
   * Requires the string length to be at most `n` characters.
   *
   * @param {number} n - Maximum character length.
   * @returns {StringSchema} Cloned string schema with maximum length check.
   */
  max(n) {
    return this._addCheck((v) => v.length <= n, `Must be at most ${n} characters`);
  }

  /**
   * Rejects empty or whitespace-only strings.
   *
   * @returns {StringSchema} Cloned string schema with non-empty check.
   */
  nonempty() {
    return this._addCheck((v) => v.trim().length > 0, 'Cannot be empty');
  }

  /**
   * Validates basic email address format.
   *
   * @returns {StringSchema} Cloned string schema with email check.
   */
  email() {
    return this._addCheck((v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), 'Invalid email address');
  }
}

/**
 * Schema validator for numeric values (with numeric string coercion) and range/integer constraints.
 */
class NumberSchema extends SchemaType {
  /**
   * Creates a number schema validator with coercion for non-empty numeric strings.
   */
  constructor() {
    super((val, path) => {
      // Guard against empty strings coercing to 0 via Number('').
      const num = typeof val === 'string' && val.trim() !== '' ? Number(val) : val;
      if (typeof num !== 'number' || Number.isNaN(num)) {
        return { ok: false, errors: [{ path, message: `Expected number, got ${typeof val}` }] };
      }
      return { ok: true, value: num };
    }, { type: 'number' });
  }

  /**
   * Preserves `NumberSchema` prototype methods when chaining modifiers.
   *
   * @returns {NumberSchema} Cloned number schema instance.
   */
  _clone() {
    const copy = new NumberSchema();
    copy._optional = this._optional;
    copy._default = this._default;
    copy._hasDefault = this._hasDefault;
    copy._checks = [...this._checks];
    return copy;
  }

  /**
   * Requires the number to be greater than or equal to `n`.
   *
   * @param {number} n - Inclusive lower bound.
   * @returns {NumberSchema} Cloned number schema with lower-bound check.
   */
  min(n) {
    return this._addCheck((v) => v >= n, `Must be >= ${n}`);
  }

  /**
   * Requires the number to be less than or equal to `n`.
   *
   * @param {number} n - Inclusive upper bound.
   * @returns {NumberSchema} Cloned number schema with upper-bound check.
   */
  max(n) {
    return this._addCheck((v) => v <= n, `Must be <= ${n}`);
  }

  /**
   * Requires the number to be a finite integer.
   *
   * @returns {NumberSchema} Cloned number schema with integer check.
   */
  int() {
    return this._addCheck((v) => Number.isInteger(v), 'Must be an integer');
  }
}

/**
 * Schema builder namespace providing primitive, collection, and object validators.
 */
export const s = {
  string: () => new StringSchema(),
  number: () => new NumberSchema(),
  boolean: () =>
    new SchemaType((val, path) => {
      if (typeof val === 'boolean') return { ok: true, value: val };
      // Accept stringified booleans commonly received from query parameters or form inputs.
      if (val === 'true') return { ok: true, value: true };
      if (val === 'false') return { ok: true, value: false };
      return { ok: false, errors: [{ path, message: `Expected boolean, got ${typeof val}` }] };
    }, { type: 'boolean' }),
  enum: (values) =>
    new SchemaType((val, path) => {
      if (!values.includes(val)) {
        return { ok: false, errors: [{ path, message: `Expected one of [${values.join(', ')}]` }] };
      }
      return { ok: true, value: val };
    }, { type: 'enum', values }),
  array: (itemSchema) =>
    new SchemaType((val, path) => {
      if (!Array.isArray(val)) {
        return { ok: false, errors: [{ path, message: `Expected array, got ${typeof val}` }] };
      }
      const out = [];
      const errors = [];
      for (let i = 0; i < val.length; i++) {
        const res = itemSchema.parse(val[i], `${path}[${i}]`);
        if (!res.ok) errors.push(...res.errors);
        else out.push(res.value);
      }
      return errors.length ? { ok: false, errors } : { ok: true, value: out };
    }, { type: 'array', item: itemSchema.describe() }),
  object: (shape) =>
    new SchemaType((val, path) => {
      // Explicitly exclude null and arrays because typeof null/[] === 'object' in JS.
      if (typeof val !== 'object' || val === null || Array.isArray(val)) {
        return { ok: false, errors: [{ path, message: 'Expected object' }] };
      }
      const out = {};
      const errors = [];
      // Only declared keys in `shape` are copied, stripping unexpected extra properties.
      for (const [key, fieldSchema] of Object.entries(shape)) {
        const res = fieldSchema.parse(val[key], `${path}.${key}`);
        if (!res.ok) {
          errors.push(...res.errors);
        } else if (res.value !== undefined) {
          out[key] = res.value;
        }
      }
      return errors.length ? { ok: false, errors } : { ok: true, value: out };
    }, {
      type: 'object',
      shape: Object.fromEntries(Object.entries(shape).map(([k, v]) => [k, v.describe()])),
    }),
  any: () => new SchemaType((val) => ({ ok: true, value: val }), { type: 'any' }),
};
