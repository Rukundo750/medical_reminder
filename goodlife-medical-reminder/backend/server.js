const env = require('./config/env');
const { pool } = require('./config/db');
const app = require('./app');
const reminderJob = require('./jobs/reminderJob');

async function start() {
  try {
    await pool.query('SELECT 1');
  } catch (err) {
    console.error(`[startup] Cannot connect to MySQL at ${env.db.host}:${env.db.port}/${env.db.database}: ${err.message}`);
    console.error('[startup] Is MySQL running, and have you run "npm run db:setup"?');
    process.exit(1);
  }

  // Express 5 passes listen errors (e.g. port already in use) to this callback.
  const server = app.listen(env.port, (err) => {
    if (err) {
      console.error(`[startup] Cannot listen on port ${env.port}: ${err.code === 'EADDRINUSE' ? 'the port is already in use (is the server already running?)' : err.message}`);
      process.exit(1);
    }
    console.log(`GoodLife Medical Reminder running at http://localhost:${env.port} (${env.nodeEnv}, TZ ${env.timezone})`);
    reminderJob.start();
  });

  const shutdown = (signal) => {
    console.log(`[shutdown] ${signal} received, closing...`);
    reminderJob.stop();
    server.close(async () => {
      await app.locals.sessionStore.close().catch(() => {});
      await pool.end().catch(() => {});
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10000).unref();
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

start();
