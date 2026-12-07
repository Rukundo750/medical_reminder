/**
 * MySQL connection pool (mysql2). All queries in the application use
 * parameterised placeholders (?) to prevent SQL injection (SRS 4.1).
 */
const mysql = require('mysql2/promise');
const env = require('./env');
const { utcOffset } = require('../utils/datetime');

const pool = mysql.createPool({
  host: env.db.host,
  port: env.db.port,
  user: env.db.user,
  password: env.db.password,
  database: env.db.database,
  ssl: env.db.ssl,
  waitForConnections: true,
  connectionLimit: 10,
  // Return DATE/DATETIME as plain strings in clinic local time (no JS Date conversion).
  dateStrings: true,
  decimalNumbers: true,
});

// Make NOW()/CURRENT_TIMESTAMP in MySQL agree with the clinic time zone.
pool.pool.on('connection', (conn) => {
  conn.query('SET time_zone = ?', [utcOffset()], (err) => {
    if (err) console.error('[db] Could not set session time zone:', err.message);
  });
});

/** Run a query and return rows (SELECT) or the result header (INSERT/UPDATE/DELETE). */
async function query(sql, params = [], conn = pool) {
  const [rows] = await conn.query(sql, params);
  return rows;
}

/** Return the first row or null. */
async function queryOne(sql, params = [], conn = pool) {
  const rows = await query(sql, params, conn);
  return rows[0] || null;
}

/**
 * Run `work(conn)` inside a transaction. Commits on success, rolls back on
 * any error and re-throws it (SRS 4.4: transactions for important operations).
 */
async function transaction(work) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const result = await work(conn);
    await conn.commit();
    return result;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

module.exports = { pool, query, queryOne, transaction };
