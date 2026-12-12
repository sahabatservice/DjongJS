import { registerDbDriver } from '../../src/index.js';

/**
 * Optional MySQL / MariaDB / PlanetScale adapter template for DjongJS.
 * Requires: `npm install mysql2`
 */
export function enableMysqlDriver() {
  registerDbDriver('mysql', async (uri) => {
    // Dynamically import `mysql2/promise` so MySQL remains an optional dependency
    const mysql = await import('mysql2/promise');
    const pool = mysql.createPool(uri);
    return {
      raw: pool,
      async query(sql, params = []) {
        // Use prepared statement execution and unwrap the rows tuple element
        const [rows] = await pool.execute(sql, params);
        return rows;
      },
      async exec(sql, params = []) {
        // Unwrap the ResultSetHeader/metadata tuple element for write statements
        const [result] = await pool.execute(sql, params);
        return result;
      },
      async ping() {
        await pool.query('SELECT 1');
        return true;
      },
      async close() {
        // Close all pooled connections on shutdown
        await pool.end();
      },
    };
  });
}
