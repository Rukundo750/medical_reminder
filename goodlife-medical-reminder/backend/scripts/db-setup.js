/**
 * Create the database from database/schema.sql and (optionally) load the
 * demo data from database/seed.sql.
 *
 *   npm run db:setup              -> schema + demo data
 *   npm run db:setup -- --no-seed -> schema only
 *
 * WARNING: schema.sql drops and recreates all tables.
 */
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const env = require('../config/env');
const { utcOffset } = require('../utils/datetime');

const DB_DIR = path.join(__dirname, '..', '..', 'database');

async function main() {
  const withSeed = !process.argv.includes('--no-seed');
  const conn = await mysql.createConnection({
    host: env.db.host, port: env.db.port, user: env.db.user, password: env.db.password,
    multipleStatements: true, ssl: env.db.ssl,
  });
  try {
    await conn.query('SET time_zone = ?', [utcOffset()]);
    const schema = fs.readFileSync(path.join(DB_DIR, 'schema.sql'), 'utf8')
      .replaceAll('goodlife_medical_reminder', env.db.database);
    console.log(`Creating database "${env.db.database}"...`);
    await conn.query(schema);
    if (withSeed) {
      const seed = fs.readFileSync(path.join(DB_DIR, 'seed.sql'), 'utf8')
        .replaceAll('goodlife_medical_reminder', env.db.database);
      console.log('Loading demo data...');
      await conn.query(seed);
      console.log('Demo accounts use the password: Password@123 (see database/seed.sql)');
    }
    console.log('Done.');
  } finally {
    await conn.end();
  }
}

main().catch((err) => {
  console.error('Database setup failed:', err.message);
  process.exit(1);
});
