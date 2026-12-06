/** Background reminder scheduler (SRS section 9): runs at the configured cron interval. */
const cron = require('node-cron');
const env = require('../config/env');
const reminderService = require('../services/reminderService');

let task = null;

function start() {
  if (!env.scheduler.enabled) {
    console.log('[scheduler] disabled (SCHEDULER_ENABLED=false)');
    return;
  }
  if (!cron.validate(env.scheduler.cron)) {
    throw new Error(`SCHEDULER_CRON "${env.scheduler.cron}" is not a valid cron expression`);
  }
  task = cron.schedule(env.scheduler.cron, async () => {
    try {
      const result = await reminderService.runCycle();
      if (result.skipped) return;
      const g = result.generated;
      const d = result.dispatched;
      const generated = g.medication + g.appointment + g.refill;
      const handled = d.sent + d.cancelled + d.expired + d.failed;
      if (generated || handled) {
        console.log(`[scheduler] ${result.ranAt} generated=${generated} sent=${d.sent} cancelled=${d.cancelled} expired=${d.expired} failed=${d.failed}`);
      }
    } catch (err) {
      console.error('[scheduler] cycle failed:', err.message);
    }
  }, { timezone: env.timezone, noOverlap: true });
  console.log(`[scheduler] started (${env.scheduler.cron}, ${env.timezone})`);
}

function stop() {
  if (task) task.stop();
}

module.exports = { start, stop };
