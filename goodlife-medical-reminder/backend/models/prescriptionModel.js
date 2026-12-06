const { query, queryOne } = require('../config/db');
const { likeEscape } = require('../utils/helpers');

const SELECT_PRESCRIPTION = `
  SELECT pr.*, m.name AS medication_name, m.strength AS medication_strength, m.form AS medication_form,
         m.is_available AS medication_available,
         p.patient_number, pu.first_name AS patient_first_name, pu.last_name AS patient_last_name,
         p.assigned_doctor_id,
         du.first_name AS doctor_first_name, du.last_name AS doctor_last_name,
         (SELECT GROUP_CONCAT(TIME_FORMAT(ms.dose_time, '%H:%i') ORDER BY ms.dose_time SEPARATOR ',')
            FROM medication_schedules ms
           WHERE ms.prescription_id = pr.id AND ms.is_active = 1) AS dose_times
    FROM prescriptions pr
    JOIN medications m ON m.id = pr.medication_id
    JOIN patients p ON p.id = pr.patient_id
    JOIN users pu ON pu.id = p.user_id
    JOIN doctors d ON d.id = pr.doctor_id
    JOIN users du ON du.id = d.user_id`;

function withTimes(row) {
  if (!row) return row;
  return { ...row, dose_times: row.dose_times ? row.dose_times.split(',') : [] };
}

/**
 * scope: { patientId } for a patient, { assignedDoctorId } for a doctor
 * (patients assigned to them), nothing for admin / pharmacist.
 */
async function list({ patientId, assignedDoctorId, status, search, limit, offset }) {
  const where = [];
  const params = [];
  if (patientId) { where.push('pr.patient_id = ?'); params.push(patientId); }
  if (assignedDoctorId) { where.push('p.assigned_doctor_id = ?'); params.push(assignedDoctorId); }
  if (status) { where.push('pr.status = ?'); params.push(status); }
  if (search) {
    const s = likeEscape(search);
    where.push(`(m.name LIKE ? OR p.patient_number LIKE ? OR CONCAT(pu.first_name, ' ', pu.last_name) LIKE ?)`);
    params.push(s, s, s);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const rows = await query(
    `${SELECT_PRESCRIPTION} ${whereSql} ORDER BY pr.created_at DESC, pr.id DESC LIMIT ? OFFSET ?`,
    [...params, limit, offset],
  );
  const total = await queryOne(
    `SELECT COUNT(*) AS total FROM prescriptions pr
       JOIN medications m ON m.id = pr.medication_id
       JOIN patients p ON p.id = pr.patient_id
       JOIN users pu ON pu.id = p.user_id ${whereSql}`,
    params,
  );
  return { rows: rows.map(withTimes), total: total.total };
}

async function findById(id, conn) {
  return withTimes(await queryOne(`${SELECT_PRESCRIPTION} WHERE pr.id = ?`, [id], conn));
}

async function create(data, conn) {
  const r = await query(
    `INSERT INTO prescriptions (patient_id, doctor_id, medication_id, dosage, frequency, start_date, end_date,
       instructions, quantity_prescribed, refills_allowed, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active')`,
    [data.patient_id, data.doctor_id, data.medication_id, data.dosage, data.frequency, data.start_date,
      data.end_date || null, data.instructions || null, data.quantity_prescribed ?? null, data.refills_allowed ?? 0],
    conn,
  );
  return r.insertId;
}

const UPDATABLE = ['medication_id', 'dosage', 'frequency', 'start_date', 'end_date', 'instructions',
  'quantity_prescribed', 'refills_allowed'];

async function update(id, data, conn) {
  const fields = UPDATABLE.filter((f) => data[f] !== undefined);
  if (!fields.length) return;
  await query(
    `UPDATE prescriptions SET ${fields.map((f) => `${f} = ?`).join(', ')} WHERE id = ?`,
    [...fields.map((f) => (data[f] === '' ? null : data[f])), id],
    conn,
  );
}

async function setStatus(id, status, conn) {
  await query('UPDATE prescriptions SET status = ? WHERE id = ?', [status, id], conn);
}

/** Replace the active dose times of a prescription. */
async function replaceSchedules(prescriptionId, times, conn) {
  await query('UPDATE medication_schedules SET is_active = 0 WHERE prescription_id = ?', [prescriptionId], conn);
  for (const t of times) {
    await query(
      `INSERT INTO medication_schedules (prescription_id, dose_time, is_active) VALUES (?, ?, 1)
       ON DUPLICATE KEY UPDATE is_active = 1`,
      [prescriptionId, t],
      conn,
    );
  }
}

async function countByStatus({ assignedDoctorId } = {}) {
  const params = [];
  let join = '';
  let where = '';
  if (assignedDoctorId) {
    join = 'JOIN patients p ON p.id = pr.patient_id';
    where = 'WHERE p.assigned_doctor_id = ?';
    params.push(assignedDoctorId);
  }
  return query(`SELECT pr.status, COUNT(*) AS total FROM prescriptions pr ${join} ${where} GROUP BY pr.status`, params);
}

/** Today's dose schedule for active prescriptions (patient or doctor view). */
async function schedulesForDate(date, { patientId, assignedDoctorId }) {
  const where = [`pr.status = 'active'`, 'ms.is_active = 1', 'pr.start_date <= ?', '(pr.end_date IS NULL OR pr.end_date >= ?)'];
  const params = [date, date];
  if (patientId) { where.push('pr.patient_id = ?'); params.push(patientId); }
  if (assignedDoctorId) { where.push('p.assigned_doctor_id = ?'); params.push(assignedDoctorId); }
  return query(
    `SELECT ms.id AS schedule_id, TIME_FORMAT(ms.dose_time, '%H:%i') AS dose_time, pr.id AS prescription_id,
            pr.dosage, pr.instructions, m.name AS medication_name, m.strength AS medication_strength,
            p.id AS patient_id, p.patient_number, pu.first_name AS patient_first_name, pu.last_name AS patient_last_name,
            r.id AS reminder_id, r.status AS reminder_status, r.patient_response
       FROM medication_schedules ms
       JOIN prescriptions pr ON pr.id = ms.prescription_id
       JOIN medications m ON m.id = pr.medication_id
       JOIN patients p ON p.id = pr.patient_id
       JOIN users pu ON pu.id = p.user_id
       LEFT JOIN reminders r ON r.reminder_type = 'medication' AND r.reference_id = ms.id
                            AND r.scheduled_for = CONCAT(?, ' ', ms.dose_time)
      WHERE ${where.join(' AND ')}
      ORDER BY ms.dose_time, pu.last_name
      LIMIT 200`,
    [date, ...params],
  );
}

/**
 * Pharmacist review queue: active prescriptions that allow refills but have
 * no pending refill record yet.
 */
async function needingRefillReview(limit = 10) {
  const rows = await query(
    `${SELECT_PRESCRIPTION}
      WHERE pr.status = 'active' AND pr.refills_allowed > 0
        AND NOT EXISTS (SELECT 1 FROM prescription_refills rf WHERE rf.prescription_id = pr.id AND rf.status = 'pending')
        AND (SELECT COUNT(*) FROM prescription_refills rf WHERE rf.prescription_id = pr.id AND rf.status = 'completed') < pr.refills_allowed
      ORDER BY pr.created_at DESC LIMIT ?`,
    [limit],
  );
  return rows.map(withTimes);
}

module.exports = {
  needingRefillReview, list, findById, create, update, setStatus, replaceSchedules, countByStatus, schedulesForDate,
};
