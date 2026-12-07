/**
 * First-time database initialisation for a NEW (hosted) database.
 *
 *   npm run db:init
 *
 * Safe to run on every start: if the database already has the application
 * tables it does nothing. Only an empty database gets the schema and, unless
 * DB_INIT_SEED=false, the demo data. It never drops existing data
 * (unlike db:setup).
 */
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const env = require('../config/env');
const { utcOffset } = require('../utils/datetime');

const DB_DIR = path.join(__dirname, '..', '..', 'database');

async function main() {
  const conn = await mysql.createConnection({
    host: env.db.host, port: env.db.port, user: env.db.user, password: env.db.password,
    multipleStatements: true, ssl: env.db.ssl,
  });
  try {
    const [[{ tables }]] = await conn.query(
      `SELECT COUNT(*) AS tables FROM information_schema.TABLES
        WHERE TABLE_SCHEMA = ? AND TABLE_NAME IN ('users', 'patients', 'reminders')`, [env.db.database],
    );
    if (tables > 0) {
      console.log(`[db:init] "${env.db.database}" already has application tables - nothing to do.`);
      return;
    }
    await conn.query('SET time_zone = ?', [utcOffset()]);
    const load = (file) => fs.readFileSync(path.join(DB_DIR, file), 'utf8').replaceAll('goodlife_medical_reminder', env.db.database);
    console.log(`[db:init] Empty database "${env.db.database}": creating tables...`);
    await conn.query(load('schema.sql'));
    if (process.env.DB_INIT_SEED !== 'false') {
      console.log('[db:init] Loading demo data (set DB_INIT_SEED=false to skip)...');
      await conn.query(load('seed.sql'));
    }
    console.log('[db:init] Done.');
  } finally {
    await conn.end();
  }
}

main().catch((err) => {
  console.error('[db:init] failed:', err.message);
  process.exit(1);
});
