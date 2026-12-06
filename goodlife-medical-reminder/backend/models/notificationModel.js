const { query, queryOne } = require('../config/db');

async function create(n, conn) {
  const r = await query(
    `INSERT INTO notifications (reminder_id, patient_id, user_id, channel, notification_type, recipient, subject, message,
       is_simulated, status, error_message, provider_message_id, scheduled_for, sent_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [n.reminder_id || null, n.patient_id || null, n.user_id || null, n.channel, n.notification_type, n.recipient || null, n.subject || null,
      n.message, n.is_simulated ? 1 : 0, n.status, n.error_message || null,
      n.provider_message_id || null, n.scheduled_for || null, n.sent_at || null],
    conn,
  );
  return r.insertId;
}

/** In-app notification feed of one patient. */
async function listInApp(patientId, { unreadOnly, limit, offset }) {
  const where = [`patient_id = ?`, `channel = 'in_app'`];
  if (unreadOnly) where.push('read_at IS NULL');
  const rows = await query(
    `SELECT n.*, r.reminder_type, r.patient_response, r.status AS reminder_status, r.scheduled_for AS reminder_time
       FROM notifications n LEFT JOIN reminders r ON r.id = n.reminder_id
      WHERE ${where.map((w) => `n.${w}`).join(' AND ')}
      ORDER BY n.created_at DESC, n.id DESC LIMIT ? OFFSET ?`,
    [patientId, limit, offset],
  );
  const total = await queryOne(`SELECT COUNT(*) AS total FROM notifications n WHERE ${where.map((w) => `n.${w}`).join(' AND ')}`, [patientId]);
  return { rows, total: total.total };
}

async function countUnread(patientId) {
  const row = await queryOne(
    `SELECT COUNT(*) AS total FROM notifications WHERE patient_id = ? AND channel = 'in_app' AND read_at IS NULL`,
    [patientId],
  );
  return row.total;
}

async function markRead(id, patientId, now) {
  const r = await query(
    `UPDATE notifications SET read_at = ? WHERE id = ? AND patient_id = ? AND channel = 'in_app' AND read_at IS NULL`,
    [now, id, patientId],
  );
  return r.affectedRows;
}

async function markAllRead(patientId, now) {
  const r = await query(
    `UPDATE notifications SET read_at = ? WHERE patient_id = ? AND channel = 'in_app' AND read_at IS NULL`,
    [now, patientId],
  );
  return r.affectedRows;
}

async function markReadForReminder(reminderId, now) {
  await query(
    `UPDATE notifications SET read_at = ? WHERE reminder_id = ? AND channel = 'in_app' AND read_at IS NULL`,
    [now, reminderId],
  );
}

/** Delivery history across channels (reports / staff view). */
async function list({ patientId, assignedDoctorId, channel, status, type, from, to, limit, offset }) {
  const where = [];
  const params = [];
  if (patientId) { where.push('n.patient_id = ?'); params.push(patientId); }
  if (assignedDoctorId) { where.push('p.assigned_doctor_id = ?'); params.push(assignedDoctorId); }
  if (channel) { where.push('n.channel = ?'); params.push(channel); }
  if (status) { where.push('n.status = ?'); params.push(status); }
  if (type) { where.push('n.notification_type = ?'); params.push(type); }
  if (from) { where.push('n.created_at >= ?'); params.push(from); }
  if (to) { where.push('n.created_at <= ?'); params.push(to); }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const rows = await query(
    `SELECT n.*, p.patient_number,
            COALESCE(pu.first_name, nu.first_name) AS patient_first_name,
            COALESCE(pu.last_name, nu.last_name) AS patient_last_name,
            nu.role AS recipient_role
       FROM notifications n
       LEFT JOIN patients p ON p.id = n.patient_id
       LEFT JOIN users pu ON pu.id = p.user_id
       LEFT JOIN users nu ON nu.id = n.user_id
       ${whereSql}
      ORDER BY n.created_at DESC, n.id DESC LIMIT ? OFFSET ?`,
    [...params, limit, offset],
  );
  const total = await queryOne(
    `SELECT COUNT(*) AS total FROM notifications n LEFT JOIN patients p ON p.id = n.patient_id ${whereSql}`,
    params,
  );
  return { rows, total: total.total };
}

async function countSummary() {
  return query('SELECT channel, status, COUNT(*) AS total FROM notifications GROUP BY channel, status');
}

module.exports = {
  create, listInApp, countUnread, markRead, markAllRead, markReadForReminder, list, countSummary,
};
