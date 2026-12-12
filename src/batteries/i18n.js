/**
 * Built-in zero-dependency Internationalization (i18n) engine for DjongJS.
 * Supports nested keys, {{param}} interpolation, and Accept-Language negotiation.
 */
export class DjongI18n {
  /**
   * Initializes the i18n engine with an optional default locale and initial message dictionaries.
   */
  constructor(options = {}) {
    this.defaultLocale = options.defaultLocale || 'en';
    this.locales = new Map();
    if (options.messages) {
      for (const [locale, dict] of Object.entries(options.messages)) {
        this.addLocale(locale, dict);
      }
    }
  }

  /**
   * Registers or shallow-merges a translation dictionary for the given locale.
   */
  addLocale(locale, dict) {
    const existing = this.locales.get(locale) || {};
    this.locales.set(locale, { ...existing, ...dict });
  }

  /**
   * Negotiates the best available locale from query.lang, the Accept-Language header, or defaultLocale.
   */
  detectLocale(req, query = {}) {
    // Explicit query parameter overrides header-based negotiation when supported.
    if (query.lang && this.locales.has(query.lang)) {
      return query.lang;
    }
    const header = req?.headers?.['accept-language'] || '';
    for (const part of header.split(',')) {
      // Strip quality weights (e.g., ';q=0.9') and normalize case.
      const code = part.split(';')[0].trim().toLowerCase();
      if (!code) continue;
      if (this.locales.has(code)) return code;
      // Fall back from regional tag (e.g., 'en-us') to base language ('en').
      const base = code.split('-')[0];
      if (this.locales.has(base)) return base;
    }
    return this.defaultLocale;
  }

  /**
   * Resolves a dot-delimited translation key from a locale's dictionary.
   */
  _lookup(locale, key) {
    const dict = this.locales.get(locale);
    if (!dict) return undefined;
    return key.split('.').reduce((acc, part) => (acc && typeof acc === 'object' ? acc[part] : undefined), dict);
  }

  /**
   * Translates a key for the given locale (falling back to defaultLocale) and interpolates {{param}} tokens.
   */
  t(locale, key, params = {}) {
    let template = this._lookup(locale, key);
    if (template === undefined) {
      template = this._lookup(this.defaultLocale, key);
    }
    // Return the key itself when missing or pointing to a nested namespace object rather than a string.
    if (typeof template !== 'string') return key;
    // Preserve unmatched {{placeholder}} tokens verbatim when no value is provided.
    return template.replace(/\{\{(\w+)\}\}/g, (_, k) =>
      params[k] !== undefined ? String(params[k]) : `{{${k}}}`
    );
  }
}
