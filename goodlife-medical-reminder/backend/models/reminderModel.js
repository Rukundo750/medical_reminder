const { query, queryOne } = require('../config/db');

/**
 * Insert a reminder unless one already exists for the same event
 * (reminder_type + reference_id + scheduled_for). Returns true if created.
 * Business rule 10 / SRS 4.4: no duplicate reminders.
 */
async function createIfAbsent(r, conn) {
  try {
    await query(
      `INSERT INTO reminders (patient_id, reminder_type, reference_id, scheduled_for, title, message)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [r.patient_id, r.reminder_type, r.reference_id, r.scheduled_for, r.title, r.message],
      conn,
    );
    return true;
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') return false; // uq_reminder_event: already generated
    throw err;
  }
}

/** Which of these events already have a reminder? Returns a Set of "refId|scheduled_for". */
async function existingKeys(reminderType, referenceIds, from, conn) {
  if (!referenceIds.length) return new Set();
  const rows = await query(
    `SELECT reference_id, scheduled_for FROM reminders
      WHERE reminder_type = ? AND reference_id IN (?) AND scheduled_for >= ?`,
    [reminderType, referenceIds, from],
    conn,
  );
  return new Set(rows.map((r) => `${r.reference_id}|${r.scheduled_for}`));
}

async function findDue(now, limit = 200) {
  return query(
    `SELECT * FROM reminders WHERE status = 'pending' AND scheduled_for <= ?
      ORDER BY scheduled_for ASC LIMIT ?`,
    [now, limit],
  );
}

/** Atomically claim a pending reminder so it is never processed twice. */
async function claim(id) {
  const r = await query(`UPDATE reminders SET status = 'processing' WHERE id = ? AND status = 'pending'`, [id]);
  return r.affectedRows === 1;
}

async function setStatus(id, status, sentAt = null) {
  await query('UPDATE reminders SET status = ?, sent_at = COALESCE(?, sent_at) WHERE id = ?', [status, sentAt, id]);
}

/**
 * Remove not-yet-delivered reminders for an event (cancelled appointment,
 * discontinued prescription, changed time...). Pending reminders were never
 * delivered, so they carry no history; deleting them also frees the unique
 * key so the event can be regenerated with its new details.
 */
async function deletePending(reminderType, referenceIds, conn) {
  if (!referenceIds.length) return 0;
  const r = await query(
    `DELETE FROM reminders
      WHERE reminder_type = ? AND reference_id IN (?) AND status = 'pending'`,
    [reminderType, referenceIds],
    conn,
  );
  return r.affectedRows;
}

/** Pending reminders of one patient that are not yet due (regenerated after a language change). */
async function deletePendingFutureForPatient(patientId, after) {
  const r = await query(
    `DELETE FROM reminders WHERE patient_id = ? AND status = 'pending' AND scheduled_for > ?`,
    [patientId, after],
  );
  return r.affectedRows;
}

/** Recover reminders left in 'processing' by a crash (older than 10 minutes). */
async function releaseStuck(before) {
  const r = await query(
    `UPDATE reminders SET status = 'pending' WHERE status = 'processing' AND scheduled_for < ?`,
    [before],
  );
  return r.affectedRows;
}

async function findById(id) {
  return queryOne('SELECT * FROM reminders WHERE id = ?', [id]);
}

async function respond(id, response, respondedAt) {
  await query('UPDATE reminders SET patient_response = ?, responded_at = ? WHERE id = ?', [response, respondedAt, id]);
}

/** Reminder history with scope + filters. */
async function list({ patientId, assignedDoctorId, type, status, response, from, to, limit, offset }) {
  const where = [];
  const params = [];
  if (patientId) { where.push('r.patient_id = ?'); params.push(patientId); }
  if (assignedDoctorId) { where.push('p.assigned_doctor_id = ?'); params.push(assignedDoctorId); }
  if (type) { where.push('r.reminder_type = ?'); params.push(type); }
  if (status) { where.push('r.status = ?'); params.push(status); }
  if (response === 'none') where.push('r.patient_response IS NULL');
  else if (response) { where.push('r.patient_response = ?'); params.push(response); }
  if (from) { where.push('r.scheduled_for >= ?'); params.push(from); }
  if (to) { where.push('r.scheduled_for <= ?'); params.push(to); }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const rows = await query(
    `SELECT r.*, p.patient_number, pu.first_name AS patient_first_name, pu.last_name AS patient_last_name
       FROM reminders r
       JOIN patients p ON p.id = r.patient_id
       JOIN users pu ON pu.id = p.user_id
       ${whereSql}
      ORDER BY r.scheduled_for DESC, r.id DESC
      LIMIT ? OFFSET ?`,
    [...params, limit, offset],
  );
  const total = await queryOne(
    `SELECT COUNT(*) AS total FROM reminders r JOIN patients p ON p.id = r.patient_id ${whereSql}`,
    params,
  );
  return { rows, total: total.total };
}

/** Upcoming (pending) reminders for a patient. */
async function upcomingForPatient(patientId, now, limit = 10) {
  return query(
    `SELECT * FROM reminders WHERE patient_id = ? AND status = 'pending' AND scheduled_for >= ?
      ORDER BY scheduled_for ASC LIMIT ?`,
    [patientId, now, limit],
  );
}

/** Sent reminders still waiting for the patient's answer. */
async function awaitingResponse(patientId, limit = 10) {
  return query(
    `SELECT * FROM reminders WHERE patient_id = ? AND status = 'sent' AND patient_response IS NULL
      ORDER BY scheduled_for DESC LIMIT ?`,
    [patientId, limit],
  );
}

async function countSummary({ since } = {}) {
  const params = [];
  let where = '';
  if (since) { where = 'WHERE scheduled_for >= ?'; params.push(since); }
  return query(`SELECT reminder_type, status, COUNT(*) AS total FROM reminders ${where} GROUP BY reminder_type, status`, params);
}

// ---- Sources the scheduler generates reminders from -----------------------

/** Active dose times of active prescriptions overlapping [fromDate, toDate]. */
async function medicationSources(fromDate, toDate, prescriptionId) {
  const params = [toDate, fromDate];
  let extra = '';
  if (prescriptionId) { extra = 'AND pr.id = ?'; params.push(prescriptionId); }
  return query(
    `SELECT ms.id AS schedule_id, TIME_FORMAT(ms.dose_time, '%H:%i:%s') AS dose_time,
            pr.id AS prescription_id, pr.patient_id, pr.dosage, pr.instructions, pr.start_date, pr.end_date,
            m.name AS medication_name, m.strength, u.language
       FROM medication_schedules ms
       JOIN prescriptions pr ON pr.id = ms.prescription_id
       JOIN medications m ON m.id = pr.medication_id
       JOIN patients p ON p.id = pr.patient_id
       JOIN users u ON u.id = p.user_id
      WHERE ms.is_active = 1 AND pr.status = 'active' AND u.is_active = 1
        AND pr.start_date <= ? AND (pr.end_date IS NULL OR pr.end_date >= ?) ${extra}`,
    params,
  );
}

/** Scheduled appointments between two datetimes. */
async function appointmentSources(from, to, appointmentId) {
  const params = [from, to];
  let extra = '';
  if (appointmentId) { extra = 'AND a.id = ?'; params.push(appointmentId); }
  return query(
    `SELECT a.id, a.patient_id, a.appointment_datetime, a.reason,
            du.first_name AS doctor_first_name, du.last_name AS doctor_last_name, u.language
       FROM appointments a
       JOIN doctors d ON d.id = a.doctor_id
       JOIN users du ON du.id = d.user_id
       JOIN patients p ON p.id = a.patient_id
       JOIN users u ON u.id = p.user_id
      WHERE a.status = 'scheduled' AND u.is_active = 1
        AND a.appointment_datetime > ? AND a.appointment_datetime <= ? ${extra}`,
    params,
  );
}

/** Pending refills of active prescriptions due between two dates. */
async function refillSources(fromDate, toDate, refillId) {
  const params = [fromDate, toDate];
  let extra = '';
  if (refillId) { extra = 'AND rf.id = ?'; params.push(refillId); }
  return query(
    `SELECT rf.id, rf.expected_refill_date, pr.patient_id, m.name AS medication_name, m.strength, u.language
       FROM prescription_refills rf
       JOIN prescriptions pr ON pr.id = rf.prescription_id
       JOIN medications m ON m.id = pr.medication_id
       JOIN patients p ON p.id = pr.patient_id
       JOIN users u ON u.id = p.user_id
      WHERE rf.status = 'pending' AND pr.status = 'active' AND u.is_active = 1
        AND rf.expected_refill_date >= ? AND rf.expected_refill_date <= ? ${extra}`,
    params,
  );
}

/** Is the event behind a reminder still valid at dispatch time? (rules 8 and 9) */
async function isSourceValid(reminder, now) {
  let row;
  if (reminder.reminder_type === 'medication') {
    row = await queryOne(
      `SELECT 1 AS ok FROM medication_schedules ms JOIN prescriptions pr ON pr.id = ms.prescription_id
        WHERE ms.id = ? AND ms.is_active = 1 AND pr.status = 'active'
          AND (pr.end_date IS NULL OR pr.end_date >= DATE(?))`,
      [reminder.reference_id, reminder.scheduled_for],
    );
  } else if (reminder.reminder_type === 'appointment') {
    row = await queryOne(
      `SELECT 1 AS ok FROM appointments WHERE id = ? AND status = 'scheduled' AND appointment_datetime > ?`,
      [reminder.reference_id, now],
    );
  } else {
    row = await queryOne(
      `SELECT 1 AS ok FROM prescription_refills rf JOIN prescriptions pr ON pr.id = rf.prescription_id
        WHERE rf.id = ? AND rf.status = 'pending' AND pr.status = 'active'`,
      [reminder.reference_id],
    );
  }
  return Boolean(row);
}

async function scheduleIdsForPrescription(prescriptionId, conn) {
  const rows = await query('SELECT id FROM medication_schedules WHERE prescription_id = ?', [prescriptionId], conn);
  return rows.map((r) => r.id);
}

module.exports = {
  deletePendingFutureForPatient, medicationSources, appointmentSources, refillSources, isSourceValid, scheduleIdsForPrescription,
  createIfAbsent, existingKeys, findDue, claim, setStatus, deletePending, releaseStuck, findById, respond, list,
  upcomingForPatient, awaitingResponse, countSummary,
};
