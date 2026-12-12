/**
 * Zero-dependency CSV & NDJSON Exporter for DjongJS.
 * Includes RFC 4180 escaping and spreadsheet formula-injection protection.
 */

/**
 * Formats a single cell value according to RFC 4180 and neutralizes spreadsheet formula injection.
 */
function escapeCsvCell(val) {
  let str = val === null || val === undefined ? '' : String(val);
  // Guard against Excel/Sheets formula injection (=, +, -, @)
  if (/^[=+\-@]/.test(str)) {
    str = `'${str}`;
  }
  // Wrap cells containing delimiters or newlines in double quotes and double any embedded quotes.
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Serializes an array of row objects into an RFC 4180 CSV string with optional explicit column ordering.
 */
export function toCsv(rows, columns) {
  // Emit a header-only CSV when explicit columns are provided for an empty dataset.
  if (!Array.isArray(rows) || rows.length === 0) {
    return columns?.length ? columns.map(escapeCsvCell).join(',') + '\n' : '';
  }
  // Infer column order from the first row when no explicit column list is given.
  const cols = columns && columns.length ? columns : Object.keys(rows[0]);
  const header = cols.map(escapeCsvCell).join(',');
  const lines = rows.map((row) => cols.map((c) => escapeCsvCell(row[c])).join(','));
  return [header, ...lines].join('\n') + '\n';
}

/**
 * Serializes an array of row objects into Newline-Delimited JSON (NDJSON) with a trailing newline.
 */
export function toNdjson(rows) {
  if (!Array.isArray(rows) || rows.length === 0) return '';
  return rows.map((r) => JSON.stringify(r)).join('\n') + '\n';
}
