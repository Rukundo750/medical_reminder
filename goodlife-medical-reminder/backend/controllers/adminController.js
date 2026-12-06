/** Administrator-only: activity logs, system settings and scheduler control. */
const AppError = require('../utils/AppError');
const activityLogModel = require('../models/activityLogModel');
const settingsModel = require('../models/settingsModel');
const settingsService = require('../services/settingsService');
const reminderService = require('../services/reminderService');
const activity = require('../services/activityLogger');
const emailService = require('../services/emailService');
const notificationService = require('../services/notificationService');
const { pagination, paged } = require('../utils/helpers');

async function activityLogs(req, res) {
  const pg = pagination(req.filters, 50);
  const f = req.filters;
  const { rows, total } = await activityLogModel.list({
    action: f.action, search: f.search,
    from: f.from ? `${f.from} 00:00:00` : undefined,
    to: f.to ? `${f.to} 23:59:59` : undefined,
    ...pg,
  });
  res.json({ success: true, ...paged(rows, total, pg) });
}

async function getSettings(req, res) {
  res.json({ success: true, data: await settingsModel.all() });
}

/** Update settings; only known keys are accepted and each is validated. */
async function updateSettings(req, res) {
  const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : null;
  if (!body || !Object.keys(body).length) throw AppError.badRequest('Send the settings to update.');
  const errors = [];
  const updates = {};
  for (const [key, raw] of Object.entries(body)) {
    const rule = settingsService.RULES[key];
    if (!rule) { errors.push({ field: key, message: 'Unknown setting.' }); continue; }
    const value = String(raw).trim();
    const ok = rule(value);
    if (ok !== true) errors.push({ field: key, message: ok });
    else updates[key] = settingsService.NORMALIZE[key] ? settingsService.NORMALIZE[key](value) : value;
  }
  if (errors.length) throw new AppError(422, 'Please correct the highlighted fields.', { errors });

  for (const [key, value] of Object.entries(updates)) await settingsModel.set(key, value, req.user.id);
  settingsService.invalidate();
  await activity.log(req, 'settings_updated', {
    entityType: 'settings', details: Object.entries(updates).map(([k, v]) => `${k}=${v}`).join('; '),
  });
  res.json({ success: true, message: 'Settings saved.', data: await settingsModel.all() });
}

/** Run one scheduler cycle now (useful for demonstrations and testing). */
async function runScheduler(req, res) {
  const result = await reminderService.runCycle();
  if (!result.skipped) {
    const g = result.generated;
    const d = result.dispatched;
    await activity.log(req, 'scheduler_run_manual', {
      entityType: 'system',
      details: `Generated ${g.medication} medication, ${g.appointment} appointment, ${g.refill} refill reminder(s); `
        + `sent ${d.sent}, cancelled ${d.cancelled}, expired ${d.expired}, failed ${d.failed}`,
    });
  }
  res.json({ success: true, message: result.skipped ? 'The scheduler is already running.' : 'Scheduler cycle completed.', data: result });
}

/** Email provider status; ?verify=1 also checks the credentials with Brevo. */
async function emailStatus(req, res) {
  const data = emailService.status();
  if (req.query.verify === '1') data.verification = await emailService.verify();
  data.siteUrl = await settingsService.siteUrl();
  res.json({ success: true, data });
}

/** Send a test email to the given address (default: the administrator's own). */
async function testEmail(req, res) {
  const to = req.validated.to || req.user.email;
  if (!emailService.isConfigured()) {
    throw new AppError(400, 'Email delivery is not configured.', { detail: emailService.status().problem });
  }
  const result = await notificationService.sendTestEmail(req.user, to);
  await activity.log(req, 'email_test', { entityType: 'system', details: `Test email to ${to}: ${result.status}` });
  if (result.status !== 'sent') {
    throw new AppError(502, 'The test email could not be sent.', { detail: result.error });
  }
  res.json({ success: true, message: 'Test email sent.', data: { to, messageId: result.messageId } });
}

module.exports = {
  activityLogs, getSettings, updateSettings, runScheduler, emailStatus, testEmail,
};
