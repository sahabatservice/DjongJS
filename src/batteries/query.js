import { paginate, pick } from './utils.js';

/**
 * Zero-dependency Query, Filter, Sort, Search & Projection Engine for DjongJS.
 * Applies where filtering, substring search, sorting, field selection, and optional pagination.
 */
export function queryData(items, opts = {}) {
  // Shallow-copy input so subsequent sort() does not mutate the caller's array.
  let result = [...(items || [])];

  // Exact match or predicate filter
  if (typeof opts.where === 'function') {
    result = result.filter(opts.where);
  } else if (opts.where && typeof opts.where === 'object') {
    const entries = Object.entries(opts.where);
    result = result.filter((item) => entries.every(([k, v]) => item?.[k] === v));
  }

  // Case-insensitive text search across specified fields
  if (opts.search && Array.isArray(opts.searchFields) && opts.searchFields.length > 0) {
    const needle = String(opts.search).toLowerCase();
    result = result.filter((item) =>
      // Coerce nullish field values to empty string before substring matching.
      opts.searchFields.some((f) => String(item?.[f] ?? '').toLowerCase().includes(needle))
    );
  }

  // Sorting: { field: 'price', dir: 'desc' } or 'price:desc'
  if (opts.orderBy) {
    const [field, dirRaw] =
      typeof opts.orderBy === 'string'
        ? opts.orderBy.split(':')
        : [opts.orderBy.field, opts.orderBy.dir];
    const dir = String(dirRaw || 'asc').toLowerCase() === 'desc' ? -1 : 1;
    result.sort((a, b) => {
      const av = a?.[field];
      const bv = b?.[field];
      if (av === bv) return 0;
      return av > bv ? dir : -dir;
    });
  }

  // Field projection (applied after sorting so sort fields need not be in select)
  if (Array.isArray(opts.select) && opts.select.length > 0) {
    result = result.map((item) => pick(item, opts.select));
  }

  // Return paginated wrapper only when pagination parameters are explicitly provided.
  if (opts.page !== undefined || opts.limit !== undefined) {
    return paginate(result, { page: opts.page, limit: opts.limit });
  }

  return result;
}
