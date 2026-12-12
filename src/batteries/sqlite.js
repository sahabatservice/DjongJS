import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Built-in SQLite adapter powered by Node 22's native `node:sqlite`.
 * Zero external drivers (no better-sqlite3 or prisma needed).
 */
export class DjongSQLite {
  /**
   * Opens a SQLite database connection and enables WAL journal mode.
   *
   * @param {string} [filePath=':memory:'] - Path to the SQLite database file, or `:memory:`.
   */
  constructor(filePath = ':memory:') {
    // Ensure parent directory exists before opening a file-backed database.
    if (filePath !== ':memory:') {
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
    }
    this.filePath = filePath;
    this.db = new DatabaseSync(filePath);
    // WAL mode improves concurrent read/write throughput for web workloads.
    this.db.exec('PRAGMA journal_mode = WAL;');
  }

  /**
   * Executes one or more raw SQL statements without returning rows.
   *
   * @param {string} sql - SQL statement(s) to execute.
   */
  exec(sql) {
    this.db.exec(sql);
  }

  /**
   * Executes a prepared SELECT query and returns all matching rows as plain objects.
   *
   * @param {string} sql - Parameterized SQL query.
   * @param {Array|object} [params=[]] - Positional array or named parameter object.
   * @returns {object[]} Array of cloned row objects.
   */
  query(sql, params = []) {
    const stmt = this.db.prepare(sql);
    const rows = Array.isArray(params) ? stmt.all(...params) : stmt.all(params);
    // Shallow-copy rows because node:sqlite returns null-prototype objects.
    return rows.map((row) => ({ ...row }));
  }

  /**
   * Executes a prepared SELECT query and returns the first matching row or null.
   *
   * @param {string} sql - Parameterized SQL query.
   * @param {Array|object} [params=[]] - Positional array or named parameter object.
   * @returns {object | null} First row as a plain object, or null if none matched.
   */
  get(sql, params = []) {
    const stmt = this.db.prepare(sql);
    const row = Array.isArray(params) ? stmt.get(...params) : stmt.get(params);
    return row ? { ...row } : null;
  }

  /**
   * Executes a prepared write statement (INSERT, UPDATE, DELETE).
   *
   * @param {string} sql - Parameterized SQL statement.
   * @param {Array|object} [params=[]] - Positional array or named parameter object.
   * @returns {object} Execution summary including `changes` and `lastInsertRowid`.
   */
  run(sql, params = []) {
    const stmt = this.db.prepare(sql);
    return Array.isArray(params) ? stmt.run(...params) : stmt.run(params);
  }

  /**
   * Idempotent schema migration runner.
   * Each migration is { id: '001_init', sql: 'CREATE TABLE ...' }.
   *
   * @param {Array<{ id: string, sql: string }>} [migrations=[]] - Ordered list of migrations to apply.
   * @returns {string[]} IDs of migrations newly applied during this run.
   */
  migrate(migrations = []) {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS _djong_migrations (
        id TEXT PRIMARY KEY,
        applied_at TEXT NOT NULL
      );
    `);

    const applied = [];
    for (const m of migrations) {
      const exists = this.get('SELECT id FROM _djong_migrations WHERE id = ?', [m.id]);
      if (exists) continue;
      this.db.exec(m.sql);
      this.run('INSERT INTO _djong_migrations (id, applied_at) VALUES (?, ?)', [
        m.id,
        new Date().toISOString(),
      ]);
      applied.push(m.id);
    }
    return applied;
  }

  /**
   * Closes the underlying SQLite database handle.
   */
  close() {
    this.db.close();
  }

  /**
   * Zero-boilerplate ORM-lite table helper with identifier sanitization & parameterized queries.
   *
   * @param {string} tableName - Valid SQL identifier for the table.
   * @param {Record<string, string>} [columns] - Optional column definitions to auto-create the table if missing.
   * @returns {{ insert: Function, find: Function, findOne: Function, update: Function, remove: Function }} CRUD helpers bound to the table.
   */
  table(tableName, columns) {
    // Whitelist alphanumeric/underscore identifiers to prevent SQL injection via table or column names.
    const safeIdent = (name) => {
      if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(name)) {
        throw new Error(`Invalid SQL identifier "${name}"`);
      }
      return name;
    };

    const tbl = safeIdent(tableName);
    if (columns && typeof columns === 'object') {
      const defs = Object.entries(columns)
        .map(([col, def]) => `${safeIdent(col)} ${def}`)
        .join(', ');
      this.exec(`CREATE TABLE IF NOT EXISTS ${tbl} (${defs});`);
    }

    const sqlite = this;
    return {
      insert(record) {
        const keys = Object.keys(record).map(safeIdent);
        const placeholders = keys.map(() => '?').join(', ');
        const values = keys.map((k) => record[k]);
        const info = sqlite.run(
          `INSERT INTO ${tbl} (${keys.join(', ')}) VALUES (${placeholders})`,
          values
        );
        return { id: info.lastInsertRowid, ...record };
      },
      find(where = {}) {
        const keys = Object.keys(where).map(safeIdent);
        if (keys.length === 0) return sqlite.query(`SELECT * FROM ${tbl}`);
        const clause = keys.map((k) => `${k} = ?`).join(' AND ');
        return sqlite.query(`SELECT * FROM ${tbl} WHERE ${clause}`, keys.map((k) => where[k]));
      },
      findOne(where = {}) {
        return this.find(where)[0] ?? null;
      },
      update(id, patch) {
        const keys = Object.keys(patch).map(safeIdent);
        // Return the existing row directly when patch is empty to avoid invalid `SET` syntax.
        if (keys.length === 0) return this.findOne({ id });
        const sets = keys.map((k) => `${k} = ?`).join(', ');
        sqlite.run(`UPDATE ${tbl} SET ${sets} WHERE id = ?`, [...keys.map((k) => patch[k]), id]);
        return this.findOne({ id });
      },
      remove(id) {
        const info = sqlite.run(`DELETE FROM ${tbl} WHERE id = ?`, [id]);
        return info.changes > 0;
      },
    };
  }
}
