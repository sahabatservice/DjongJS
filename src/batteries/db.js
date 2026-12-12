import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

/**
 * Zero-dependency reactive embedded database for DjongJS.
 * Supports atomic JSON persistence, querying, and change listeners for realtime sync.
 */
export class DjongDB {
  /**
   * Creates an embedded JSON database instance, loading existing data from disk if configured.
   *
   * @param {string} [filePath=':memory:'] - File path for JSON persistence, or `':memory:'` for in-memory only.
   */
  constructor(filePath = ':memory:') {
    this.filePath = filePath;
    this.data = {};
    this.listeners = new Map();
    this._load();
  }

  /**
   * Loads persisted JSON data from disk into memory when not running in `:memory:` mode.
   *
   * @returns {void}
   */
  _load() {
    if (this.filePath === ':memory:') return;
    try {
      if (fs.existsSync(this.filePath)) {
        const raw = fs.readFileSync(this.filePath, 'utf8');
        this.data = raw.trim() ? JSON.parse(raw) : {};
      }
    } catch {
      // Reset to an empty store if the backing file is unreadable or contains invalid JSON.
      this.data = {};
    }
  }

  /**
   * Atomically persists the in-memory dataset to disk via a temporary file and rename.
   *
   * @returns {void}
   */
  _save() {
    if (this.filePath === ':memory:') return;
    const dir = path.dirname(this.filePath);
    fs.mkdirSync(dir, { recursive: true });
    // Write to a sibling temp file then rename so readers never observe a half-written JSON file.
    const tmp = `${this.filePath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2), 'utf8');
    fs.renameSync(tmp, this.filePath);
  }

  /**
   * Notifies all registered change listeners for a collection with shallow-cloned rows.
   *
   * @param {string} collectionName - Collection whose subscribers should be invoked.
   * @returns {void}
   */
  _notify(collectionName) {
    const subs = this.listeners.get(collectionName);
    if (!subs) return;
    const rows = this.collection(collectionName).find();
    for (const fn of subs) {
      try {
        fn(rows);
      } catch {
        // Ignore subscriber errors to keep DB resilient
      }
    }
  }

  /**
   * Subscribes to mutations on a named collection.
   *
   * @param {string} collectionName - Collection name to observe.
   * @param {Function} fn - Callback invoked with the updated array of documents.
   * @returns {Function} Unsubscribe function that removes this listener.
   */
  onChange(collectionName, fn) {
    if (!this.listeners.has(collectionName)) {
      this.listeners.set(collectionName, new Set());
    }
    this.listeners.get(collectionName).add(fn);
    return () => this.listeners.get(collectionName)?.delete(fn);
  }

  /**
   * Returns a collection handle for querying and mutating documents in `name`.
   *
   * @param {string} name - Collection name (created lazily if it does not exist).
   * @returns {Object} Collection API exposing `find`, `findOne`, `insert`, `update`, `remove`, `count`, and `clear`.
   */
  collection(name) {
    if (!this.data[name]) {
      this.data[name] = [];
    }

    const db = this;
    return {
      find(predicate) {
        const list = db.data[name];
        // Shallow-clone every returned document so caller mutations cannot corrupt stored state.
        if (!predicate) return list.map((item) => ({ ...item }));
        if (typeof predicate === 'function') {
          return list.filter(predicate).map((item) => ({ ...item }));
        }
        return list
          .filter((item) =>
            Object.entries(predicate).every(([k, v]) => item[k] === v)
          )
          .map((item) => ({ ...item }));
      },

      findOne(predicate) {
        return this.find(predicate)[0] ?? null;
      },

      insert(doc) {
        // Default to an 8-char UUID prefix and ISO timestamp unless explicitly supplied in `doc`.
        const record = {
          id: doc.id ?? crypto.randomUUID().slice(0, 8),
          createdAt: doc.createdAt ?? new Date().toISOString(),
          ...doc,
        };
        db.data[name].push(record);
        db._save();
        db._notify(name);
        return { ...record };
      },

      update(id, patch) {
        const idx = db.data[name].findIndex((item) => item.id === id);
        if (idx === -1) return null;
        // Re-apply `id` after `...patch` so callers cannot overwrite the document's primary key.
        const updated = {
          ...db.data[name][idx],
          ...patch,
          id,
          updatedAt: new Date().toISOString(),
        };
        db.data[name][idx] = updated;
        db._save();
        db._notify(name);
        return { ...updated };
      },

      remove(id) {
        const before = db.data[name].length;
        db.data[name] = db.data[name].filter((item) => item.id !== id);
        if (db.data[name].length === before) return false;
        db._save();
        db._notify(name);
        return true;
      },

      count(predicate) {
        return this.find(predicate).length;
      },

      clear() {
        db.data[name] = [];
        db._save();
        db._notify(name);
      },
    };
  }
}
