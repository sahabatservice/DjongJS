import { registerDbDriver } from '../../src/index.js';

/**
 * Optional PostgreSQL / CockroachDB / Supabase adapter template for DjongJS.
 * Requires: `npm install pg`
 */
export function enablePostgresDriver() {
  registerDbDriver('postgres', async (uri) => {
    // Dynamically import `pg` so PostgreSQL remains an optional peer dependency
    const { Pool } = await import('pg');
    const pool = new Pool({ connectionString: uri });
    return {
      raw: pool,
      async query(sql, params = []) {
        // Return only result rows to match DjongJS driver query contract
        const res = await pool.query(sql, params);
        return res.rows;
      },
      async exec(sql, params = []) {
        return pool.query(sql, params);
      },
      async ping() {
        const res = await pool.query('SELECT 1 AS ok');
        return res.rows[0]?.ok === 1;
      },
      async close() {
        // Drain all pooled connections cleanly on shutdown
        await pool.end();
      },
    };
  });
}
