/**
 * Back up the database to database/backups/<name>-<timestamp>.sql using
 * mysqldump (SRS 4.4 "Database backups should be supported").
 *
 *   npm run db:backup
 *
 * Set MYSQLDUMP_PATH in .env if mysqldump is not on the PATH
 * (e.g. C:/xampp/mysql/bin/mysqldump.exe).
 */
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const env = require('../config/env');
const { nowLocal } = require('../utils/datetime');

const BACKUP_DIR = path.join(__dirname, '..', '..', 'database', 'backups');
const dumpBin = process.env.MYSQLDUMP_PATH || 'mysqldump';

fs.mkdirSync(BACKUP_DIR, { recursive: true });
const stamp = nowLocal().replace(/[: ]/g, '-');
const file = path.join(BACKUP_DIR, `${env.db.database}-${stamp}.sql`);

const args = ['-h', env.db.host, '-P', String(env.db.port), '-u', env.db.user,
  '--single-transaction', '--routines', '--add-drop-table', env.db.database];
// Pass the password through the environment so it does not show in the process list.
const child = spawn(dumpBin, args, { env: { ...process.env, MYSQL_PWD: env.db.password } });
const out = fs.createWriteStream(file);
child.stdout.pipe(out);
child.stderr.on('data', (d) => process.stderr.write(d));
child.on('error', (err) => {
  console.error(`Could not run ${dumpBin}: ${err.message}. Set MYSQLDUMP_PATH in .env.`);
  fs.rmSync(file, { force: true });
  process.exit(1);
});
child.on('close', (code) => {
  if (code === 0) console.log(`Backup written to ${file}`);
  else {
    fs.rmSync(file, { force: true });
    console.error(`mysqldump exited with code ${code}`);
    process.exit(code);
  }
});
