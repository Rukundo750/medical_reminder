/** Reminder history and patient responses (FR-05, FR-09, FR-13). */
const AppError = require('../utils/AppError');
const reminderModel = require('../models/reminderModel');
const notificationModel = require('../models/notificationModel');
const access = require('../services/accessService');
const reminderService = require('../services/reminderService');
const settingsService = require('../services/settingsService');
const activity = require('../services/activityLogger');
const { pagination, paged } = require('../utils/helpers');
const { nowLocal } = require('../utils/datetime');

async function decorate(rows) {
  const now = nowLocal();
  const settings = await settingsService.get();
  return rows.map((r) => ({ ...r, display_status: reminderService.displayStatus(r, now, settings) }));
}

async function list(req, res) {
  const pg = pagination(req.filters);
  const f = req.filters;
  const scope = access.listScope(req.user);
  if (f.patient_id && req.user.role !== 'patient') {
    await access.assertCanViewPatient(req.user, f.patient_id);
    scope.patientId = f.patient_id;
  }
  const { rows, total } = await reminderModel.list({
    ...scope, type: f.type, status: f.status, response: f.response,
    from: f.from ? `${f.from} 00:00:00` : undefined,
    to: f.to ? `${f.to} 23:59:59` : undefined,
    ...pg,
  });
  res.json({ success: true, ...paged(await decorate(rows), total, pg) });
}

/** Patient confirms a reminder: acknowledged, or for doses taken / not taken. */
async function respond(req, res) {
  const reminder = await reminderModel.findById(req.params.id);
  if (!reminder || reminder.patient_id !== req.user.patientId) throw AppError.notFound('Reminder not found.');
  if (reminder.status !== 'sent') throw AppError.badRequest('Only delivered reminders can be confirmed.');
  const { response } = req.validated;
  if (reminder.reminder_type !== 'medication' && response !== 'acknowledged') {
    throw AppError.badRequest('Appointment and refill reminders can only be acknowledged.');
  }
  const now = nowLocal();
  await reminderModel.respond(reminder.id, response, now);
  await notificationModel.markReadForReminder(reminder.id, now);
  await activity.log(req, 'reminder_response', { entityType: 'reminder', entityId: reminder.id, details: response });
  const [updated] = await decorate([await reminderModel.findById(reminder.id)]);
  res.json({ success: true, message: 'Thank you, your response has been saved.', data: updated });
}

module.exports = { list, respond };
