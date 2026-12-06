const { query, queryOne } = require('../config/db');
const { likeEscape } = require('../utils/helpers');

const SELECT_PATIENT = `
  SELECT p.id, p.user_id, p.patient_number, p.date_of_birth, p.gender, p.address,
         p.emergency_contact_name, p.emergency_contact_phone, p.assigned_doctor_id,
         p.notify_sms, p.notify_email, p.created_at, p.updated_at,
         u.username, u.email, u.first_name, u.last_name, u.phone, u.is_active, u.language,
         du.first_name AS doctor_first_name, du.last_name AS doctor_last_name
    FROM patients p
    JOIN users u ON u.id = p.user_id
    LEFT JOIN doctors d ON d.id = p.assigned_doctor_id
    LEFT JOIN users du ON du.id = d.user_id`;

async function create(userId, data, conn) {
  // Insert with a temporary number, then derive the final one from the id.
  const tmp = `TMP-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const r = await query(
    `INSERT INTO patients (user_id, patient_number, date_of_birth, gender, address,
       emergency_contact_name, emergency_contact_phone, assigned_doctor_id, notify_sms, notify_email)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [userId, tmp, data.date_of_birth || null, data.gender || null, data.address || null,
      data.emergency_contact_name || null, data.emergency_contact_phone || null,
      data.assigned_doctor_id || null,
      data.notify_sms === undefined ? 1 : (data.notify_sms ? 1 : 0),
      data.notify_email === undefined ? 1 : (data.notify_email ? 1 : 0)],
    conn,
  );
  const id = r.insertId;
  const number = `GL-${new Date().getFullYear()}-${String(id).padStart(5, '0')}`;
  await query('UPDATE patients SET patient_number = ? WHERE id = ?', [number, id], conn);
  return { id, patient_number: number };
}

const UPDATABLE = ['date_of_birth', 'gender', 'address', 'emergency_contact_name',
  'emergency_contact_phone', 'assigned_doctor_id', 'notify_sms', 'notify_email'];

async function update(id, data, conn) {
  const fields = UPDATABLE.filter((f) => data[f] !== undefined);
  if (!fields.length) return;
  const values = fields.map((f) => {
    if (f === 'notify_sms' || f === 'notify_email') return data[f] ? 1 : 0;
    return data[f] === '' ? null : data[f];
  });
  await query(`UPDATE patients SET ${fields.map((f) => `${f} = ?`).join(', ')} WHERE id = ?`, [...values, id], conn);
}

async function findById(id) {
  return queryOne(`${SELECT_PATIENT} WHERE p.id = ?`, [id]);
}

async function findByUserId(userId) {
  return queryOne(`${SELECT_PATIENT} WHERE p.user_id = ?`, [userId]);
}

/** List patients; doctorId restricts to patients assigned to that doctor. */
async function list({ search, doctorId, limit, offset }) {
  const where = [];
  const params = [];
  if (doctorId) { where.push('p.assigned_doctor_id = ?'); params.push(doctorId); }
  if (search) {
    const s = likeEscape(search);
    where.push(`(p.patient_number LIKE ? OR CONCAT(u.first_name, ' ', u.last_name) LIKE ?
                 OR u.email LIKE ? OR u.phone LIKE ?)`);
    params.push(s, s, s, s);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const rows = await query(
    `${SELECT_PATIENT} ${whereSql} ORDER BY u.last_name, u.first_name LIMIT ? OFFSET ?`,
    [...params, limit, offset],
  );
  const total = await queryOne(
    `SELECT COUNT(*) AS total FROM patients p JOIN users u ON u.id = p.user_id ${whereSql}`,
    params,
  );
  return { rows, total: total.total };
}

/** Contact details needed to deliver notifications. */
async function findContact(patientId, conn) {
  return queryOne(
    `SELECT p.id, p.notify_sms, p.notify_email, u.id AS user_id, u.email, u.phone, u.first_name, u.last_name,
            u.is_active, u.language
       FROM patients p JOIN users u ON u.id = p.user_id WHERE p.id = ?`,
    [patientId],
    conn,
  );
}

async function countAll() {
  return (await queryOne('SELECT COUNT(*) AS total FROM patients')).total;
}

async function countForDoctor(doctorId) {
  return (await queryOne('SELECT COUNT(*) AS total FROM patients WHERE assigned_doctor_id = ?', [doctorId])).total;
}

async function recentForDoctor(doctorId, limit = 5) {
  return query(`${SELECT_PATIENT} WHERE p.assigned_doctor_id = ? ORDER BY p.updated_at DESC LIMIT ?`, [doctorId, limit]);
}

module.exports = {
  create, update, findById, findByUserId, list, findContact, countAll, countForDoctor, recentForDoctor,
};
