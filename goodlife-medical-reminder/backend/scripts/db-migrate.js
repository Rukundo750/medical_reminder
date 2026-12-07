/**
 * Apply pending SQL migrations from database/migrations (files named NNN_*.sql)
 * without touching existing data. Each migration runs once, inside the
 * schema_migrations bookkeeping table.
 *
 *   npm run db:migrate
 */
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const env = require('../config/env');

const DIR = path.join(__dirname, '..', '..', 'database', 'migrations');

async function main() {
  const conn = await mysql.createConnection({
    host: env.db.host, port: env.db.port, user: env.db.user, password: env.db.password,
    database: env.db.database, multipleStatements: true, ssl: env.db.ssl,
  });
  try {
    await conn.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      name VARCHAR(150) PRIMARY KEY, applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP) ENGINE=InnoDB`);
    // A database created from the current schema.sql already contains every migration.
    const [[{ hasLanguage }]] = await conn.query(
      `SELECT COUNT(*) AS hasLanguage FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'users' AND COLUMN_NAME = 'language'`, [env.db.database],
    );
    const [doneRows] = await conn.query('SELECT name FROM schema_migrations');
    const done = new Set(doneRows.map((r) => r.name));
    const files = fs.readdirSync(DIR).filter((f) => /^\d{3}_.+\.sql$/.test(f)).sort();

    let applied = 0;
    for (const file of files) {
      if (done.has(file)) continue;
      if (file.startsWith('002_') && hasLanguage) {
        await conn.query('INSERT INTO schema_migrations (name) VALUES (?)', [file]);
        console.log(`- ${file}: already included in schema, marked as applied`);
        continue;
      }
      console.log(`> applying ${file}`);
      await conn.query(fs.readFileSync(path.join(DIR, file), 'utf8'));
      await conn.query('INSERT INTO schema_migrations (name) VALUES (?)', [file]);
      applied += 1;
    }
    console.log(applied ? `Done: ${applied} migration(s) applied.` : 'Database is up to date.');
  } finally {
    await conn.end();
  }
}

main().catch((err) => {
  console.error('Migration failed:', err.message);
  process.exit(1);
});
