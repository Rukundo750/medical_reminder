const { query, queryOne } = require('../config/db');

const SELECT_REFILL = `
  SELECT rf.*, pr.patient_id, pr.status AS prescription_status, pr.dosage, pr.refills_allowed,
         m.name AS medication_name, m.strength AS medication_strength, m.is_available AS medication_available,
         p.patient_number, p.assigned_doctor_id,
         pu.first_name AS patient_first_name, pu.last_name AS patient_last_name,
         ru.first_name AS recorded_by_first_name, ru.last_name AS recorded_by_last_name
    FROM prescription_refills rf
    JOIN prescriptions pr ON pr.id = rf.prescription_id
    JOIN medications m ON m.id = pr.medication_id
    JOIN patients p ON p.id = pr.patient_id
    JOIN users pu ON pu.id = p.user_id
    LEFT JOIN users ru ON ru.id = rf.recorded_by`;

/**
 * view: 'upcoming' (pending, due today or later), 'overdue' (pending, date passed),
 * 'pending', 'completed', 'cancelled' or undefined for all.
 */
async function list({ patientId, assignedDoctorId, prescriptionId, view, today, limit, offset }) {
  const where = [];
  const params = [];
  if (patientId) { where.push('pr.patient_id = ?'); params.push(patientId); }
  if (assignedDoctorId) { where.push('p.assigned_doctor_id = ?'); params.push(assignedDoctorId); }
  if (prescriptionId) { where.push('rf.prescription_id = ?'); params.push(prescriptionId); }
  if (view === 'upcoming') { where.push(`rf.status = 'pending' AND rf.expected_refill_date >= ?`); params.push(today); }
  else if (view === 'overdue') { where.push(`rf.status = 'pending' AND rf.expected_refill_date < ?`); params.push(today); }
  else if (view) { where.push('rf.status = ?'); params.push(view); }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const order = view === 'completed' ? 'rf.completed_at DESC' : 'rf.expected_refill_date ASC';
  const rows = await query(`${SELECT_REFILL} ${whereSql} ORDER BY ${order}, rf.id DESC LIMIT ? OFFSET ?`,
    [...params, limit, offset]);
  const total = await queryOne(
    `SELECT COUNT(*) AS total FROM prescription_refills rf
       JOIN prescriptions pr ON pr.id = rf.prescription_id
       JOIN patients p ON p.id = pr.patient_id ${whereSql}`,
    params,
  );
  return { rows, total: total.total };
}

async function findById(id, conn) {
  return queryOne(`${SELECT_REFILL} WHERE rf.id = ?`, [id], conn);
}

async function create(data, conn) {
  const r = await query(
    `INSERT INTO prescription_refills (prescription_id, expected_refill_date, supply_days, notes, recorded_by)
     VALUES (?, ?, ?, ?, ?)`,
    [data.prescription_id, data.expected_refill_date, data.supply_days ?? null, data.notes || null, data.recorded_by],
    conn,
  );
  return r.insertId;
}

async function update(id, data, conn) {
  const fields = ['expected_refill_date', 'supply_days', 'quantity_dispensed', 'notes', 'recorded_by']
    .filter((f) => data[f] !== undefined);
  if (!fields.length) return;
  await query(
    `UPDATE prescription_refills SET ${fields.map((f) => `${f} = ?`).join(', ')} WHERE id = ?`,
    [...fields.map((f) => (data[f] === '' ? null : data[f])), id],
    conn,
  );
}

async function setStatus(id, status, { completedAt, recordedBy, quantityDispensed, notes } = {}, conn) {
  await query(
    `UPDATE prescription_refills
        SET status = ?, completed_at = ?, recorded_by = ?,
            quantity_dispensed = COALESCE(?, quantity_dispensed), notes = COALESCE(?, notes)
      WHERE id = ?`,
    [status, completedAt || null, recordedBy, quantityDispensed ?? null, notes || null, id],
    conn,
  );
}

async function countCompletedForPrescription(prescriptionId, conn) {
  const row = await queryOne(
    `SELECT COUNT(*) AS total FROM prescription_refills WHERE prescription_id = ? AND status = 'completed'`,
    [prescriptionId],
    conn,
  );
  return row.total;
}

async function countSummary(today) {
  return queryOne(
    `SELECT SUM(status = 'pending' AND expected_refill_date >= ?) AS upcoming,
            SUM(status = 'pending' AND expected_refill_date < ?)  AS overdue,
            SUM(status = 'completed') AS completed,
            SUM(status = 'pending') AS pending
       FROM prescription_refills`,
    [today, today],
  );
}

module.exports = { list, findById, create, update, setStatus, countCompletedForPrescription, countSummary };
