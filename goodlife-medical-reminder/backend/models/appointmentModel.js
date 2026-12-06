const { query, queryOne } = require('../config/db');

const SELECT_APPOINTMENT = `
  SELECT a.*, p.patient_number, pu.first_name AS patient_first_name, pu.last_name AS patient_last_name,
         p.assigned_doctor_id,
         du.first_name AS doctor_first_name, du.last_name AS doctor_last_name
    FROM appointments a
    JOIN patients p ON p.id = a.patient_id
    JOIN users pu ON pu.id = p.user_id
    JOIN doctors d ON d.id = a.doctor_id
    JOIN users du ON du.id = d.user_id`;

/**
 * Filters: patientId (patient scope), doctorScopeId (doctor sees their own
 * appointments and those of patients assigned to them), status, from, to.
 */
async function list({ patientId, doctorScopeId, status, from, to, upcomingOnly, now, limit, offset, order = 'ASC' }) {
  const where = [];
  const params = [];
  if (patientId) { where.push('a.patient_id = ?'); params.push(patientId); }
  if (doctorScopeId) {
    where.push('(a.doctor_id = ? OR p.assigned_doctor_id = ?)');
    params.push(doctorScopeId, doctorScopeId);
  }
  if (status) { where.push('a.status = ?'); params.push(status); }
  if (from) { where.push('a.appointment_datetime >= ?'); params.push(from); }
  if (to) { where.push('a.appointment_datetime <= ?'); params.push(to); }
  if (upcomingOnly) { where.push(`a.status = 'scheduled' AND a.appointment_datetime >= ?`); params.push(now); }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const dir = order === 'DESC' ? 'DESC' : 'ASC';
  const rows = await query(
    `${SELECT_APPOINTMENT} ${whereSql} ORDER BY a.appointment_datetime ${dir} LIMIT ? OFFSET ?`,
    [...params, limit, offset],
  );
  const total = await queryOne(
    `SELECT COUNT(*) AS total FROM appointments a JOIN patients p ON p.id = a.patient_id ${whereSql}`,
    params,
  );
  return { rows, total: total.total };
}

async function findById(id, conn) {
  return queryOne(`${SELECT_APPOINTMENT} WHERE a.id = ?`, [id], conn);
}

async function create(data, conn) {
  const r = await query(
    `INSERT INTO appointments (patient_id, doctor_id, appointment_datetime, reason, notes, created_by)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [data.patient_id, data.doctor_id, data.appointment_datetime, data.reason, data.notes || null, data.created_by],
    conn,
  );
  return r.insertId;
}

async function update(id, data, conn) {
  const fields = ['doctor_id', 'appointment_datetime', 'reason', 'notes'].filter((f) => data[f] !== undefined);
  if (!fields.length) return;
  await query(
    `UPDATE appointments SET ${fields.map((f) => `${f} = ?`).join(', ')} WHERE id = ?`,
    [...fields.map((f) => (data[f] === '' ? null : data[f])), id],
    conn,
  );
}

async function setStatus(id, status, cancellationReason, conn) {
  await query(
    'UPDATE appointments SET status = ?, cancellation_reason = ? WHERE id = ?',
    [status, cancellationReason || null, id],
    conn,
  );
}

async function countUpcoming(now, { doctorScopeId } = {}) {
  const params = [now];
  let extra = '';
  if (doctorScopeId) {
    extra = 'AND (a.doctor_id = ? OR p.assigned_doctor_id = ?)';
    params.push(doctorScopeId, doctorScopeId);
  }
  const row = await queryOne(
    `SELECT COUNT(*) AS total FROM appointments a JOIN patients p ON p.id = a.patient_id
      WHERE a.status = 'scheduled' AND a.appointment_datetime >= ? ${extra}`,
    params,
  );
  return row.total;
}

module.exports = { list, findById, create, update, setStatus, countUpcoming };
