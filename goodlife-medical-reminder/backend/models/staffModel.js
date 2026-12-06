/** Doctor and pharmacist profiles. */
const { query, queryOne } = require('../config/db');

async function createDoctor(userId, data, conn) {
  const r = await query(
    'INSERT INTO doctors (user_id, specialization, license_number) VALUES (?, ?, ?)',
    [userId, data.specialization || null, data.license_number || null],
    conn,
  );
  return r.insertId;
}

async function updateDoctor(userId, data, conn) {
  await query(
    `UPDATE doctors SET specialization = COALESCE(?, specialization),
                        license_number = COALESCE(?, license_number)
      WHERE user_id = ?`,
    [data.specialization ?? null, data.license_number ?? null, userId],
    conn,
  );
}

async function createPharmacist(userId, data, conn) {
  const r = await query(
    'INSERT INTO pharmacists (user_id, license_number) VALUES (?, ?)',
    [userId, data.license_number || null],
    conn,
  );
  return r.insertId;
}

async function updatePharmacist(userId, data, conn) {
  await query(
    'UPDATE pharmacists SET license_number = COALESCE(?, license_number) WHERE user_id = ?',
    [data.license_number ?? null, userId],
    conn,
  );
}

async function findDoctorByUserId(userId) {
  return queryOne('SELECT * FROM doctors WHERE user_id = ?', [userId]);
}

async function findPharmacistByUserId(userId) {
  return queryOne('SELECT * FROM pharmacists WHERE user_id = ?', [userId]);
}

async function findDoctorById(id) {
  return queryOne(
    `SELECT d.*, u.first_name, u.last_name, u.email, u.phone, u.is_active
       FROM doctors d JOIN users u ON u.id = d.user_id WHERE d.id = ?`,
    [id],
  );
}

/** Active doctors, for dropdowns. */
async function listDoctors() {
  return query(
    `SELECT d.id, d.specialization, u.first_name, u.last_name, u.email,
            (SELECT COUNT(*) FROM patients p WHERE p.assigned_doctor_id = d.id) AS patient_count
       FROM doctors d JOIN users u ON u.id = d.user_id
      WHERE u.is_active = 1
      ORDER BY u.last_name, u.first_name`,
  );
}

module.exports = {
  createDoctor, updateDoctor, createPharmacist, updatePharmacist,
  findDoctorByUserId, findPharmacistByUserId, findDoctorById, listDoctors,
};
