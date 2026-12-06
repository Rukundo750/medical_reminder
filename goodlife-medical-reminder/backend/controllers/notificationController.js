/** Notifications: patient in-app feed, and delivery history for staff (FR-08, FR-13). */
const AppError = require('../utils/AppError');
const notificationModel = require('../models/notificationModel');
const access = require('../services/accessService');
const { pagination, paged } = require('../utils/helpers');
const { nowLocal } = require('../utils/datetime');

async function list(req, res) {
  const pg = pagination(req.filters);
  const f = req.filters;

  if (req.user.role === 'patient') {
    const { rows, total } = await notificationModel.listInApp(req.user.patientId, { unreadOnly: Boolean(f.unread), ...pg });
    return res.json({ success: true, ...paged(rows, total, pg) });
  }

  const scope = access.listScope(req.user);
  if (f.patient_id) {
    await access.assertCanViewPatient(req.user, f.patient_id);
    scope.patientId = f.patient_id;
  }
  const { rows, total } = await notificationModel.list({
    ...scope, channel: f.channel, status: f.status, type: f.type,
    from: f.from ? `${f.from} 00:00:00` : undefined,
    to: f.to ? `${f.to} 23:59:59` : undefined,
    ...pg,
  });
  return res.json({ success: true, ...paged(rows, total, pg) });
}

async function unreadCount(req, res) {
  res.json({ success: true, count: await notificationModel.countUnread(req.user.patientId) });
}

async function markRead(req, res) {
  const changed = await notificationModel.markRead(req.params.id, req.user.patientId, nowLocal());
  if (!changed) throw AppError.notFound('Unread notification not found.');
  res.json({ success: true });
}

async function markAllRead(req, res) {
  const changed = await notificationModel.markAllRead(req.user.patientId, nowLocal());
  res.json({ success: true, message: `${changed} notification(s) marked as read.` });
}

module.exports = { list, unreadCount, markRead, markAllRead };
