/**
 * Records important activities (SRS 4.1, FR-13). Logging must never break the
 * main request, and must never include passwords or other secrets.
 */
const activityLogModel = require('../models/activityLogModel');

async function log(req, action, { entityType, entityId, details } = {}) {
  try {
    await activityLogModel.create({
      userId: req?.user?.id ?? null,
      action,
      entityType,
      entityId,
      details,
      ipAddress: req?.ip,
    });
  } catch (err) {
    console.error('[activity-log] failed to record activity:', action, err.message);
  }
}

/** For background jobs, which have no request. */
async function logSystem(action, details) {
  return log(null, action, { entityType: 'system', details });
}

module.exports = { log, logSystem };
