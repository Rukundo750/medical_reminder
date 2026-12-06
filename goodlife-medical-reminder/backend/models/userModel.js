const { query, queryOne } = require('../config/db');
const { likeEscape } = require('../utils/helpers');

// Columns that are safe to return to clients (never password_hash).
const PUBLIC_COLUMNS = `u.id, u.username, u.email, u.role, u.first_name, u.last_name, u.phone,
  u.is_active, u.must_change_password, u.last_login_at, u.created_at, u.updated_at,
  u.language, u.theme, u.first_login_at, u.onboarding_completed_at, u.welcome_email_sent_at, u.self_registered`;

async function findByLogin(identifier) {
  return queryOne(
    'SELECT * FROM users WHERE username = ? OR email = ? LIMIT 1',
    [identifier, identifier],
  );
}

async function findById(id, conn) {
  return queryOne(`SELECT ${PUBLIC_COLUMNS} FROM users u WHERE u.id = ?`, [id], conn);
}

async function findByIdWithHash(id) {
  return queryOne('SELECT * FROM users WHERE id = ?', [id]);
}

// Sortable columns of the user list (whitelist: never interpolate client input).
const SORTS = {
  name: 'u.first_name %d, u.last_name %d',
  username: 'u.username %d',
  role: 'u.role %d, u.first_name ASC',
  status: 'u.is_active %d, u.first_name ASC',
  last_login: 'u.last_login_at IS NULL, u.last_login_at %d',
  created: 'u.created_at %d',
};

async function list({ role, search, isActive, limit, offset, sort, dir }) {
  const where = [];
  const params = [];
  if (role) { where.push('u.role = ?'); params.push(role); }
  if (isActive !== undefined) { where.push('u.is_active = ?'); params.push(isActive ? 1 : 0); }
  if (search) {
    where.push(`(u.username LIKE ? OR u.email LIKE ? OR CONCAT(u.first_name, ' ', u.last_name) LIKE ?)`);
    const s = likeEscape(search);
    params.push(s, s, s);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const rows = await query(
    `SELECT ${PUBLIC_COLUMNS},
            d.id AS doctor_id, d.specialization, d.license_number AS doctor_license,
            ph.id AS pharmacist_id, ph.license_number AS pharmacist_license,
            p.id AS patient_id, p.patient_number
       FROM users u
       LEFT JOIN doctors d ON d.user_id = u.id
       LEFT JOIN pharmacists ph ON ph.user_id = u.id
       LEFT JOIN patients p ON p.user_id = u.id
       ${whereSql}
      ORDER BY ${(SORTS[sort] || SORTS.created).replace(/%d/g, dir === 'asc' ? 'ASC' : 'DESC')}, u.id DESC
      LIMIT ? OFFSET ?`,
    [...params, limit, offset],
  );
  const total = await queryOne(`SELECT COUNT(*) AS total FROM users u ${whereSql}`, params);
  return { rows, total: total.total };
}

async function create(data, conn) {
  const result = await query(
    `INSERT INTO users (username, email, password_hash, role, first_name, last_name, phone, must_change_password,
       language, self_registered)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [data.username, data.email, data.password_hash, data.role, data.first_name, data.last_name,
      data.phone || null, data.must_change_password ? 1 : 0, data.language || 'en', data.self_registered ? 1 : 0],
    conn,
  );
  return result.insertId;
}

const UPDATABLE = ['username', 'email', 'first_name', 'last_name', 'phone', 'language'];

async function update(id, data, conn) {
  const fields = UPDATABLE.filter((f) => data[f] !== undefined);
  if (!fields.length) return;
  await query(
    `UPDATE users SET ${fields.map((f) => `${f} = ?`).join(', ')} WHERE id = ?`,
    [...fields.map((f) => (data[f] === '' ? null : data[f])), id],
    conn,
  );
}

async function setActive(id, isActive) {
  await query('UPDATE users SET is_active = ? WHERE id = ?', [isActive ? 1 : 0, id]);
}

async function setPassword(id, passwordHash, mustChange) {
  await query(
    'UPDATE users SET password_hash = ?, must_change_password = ? WHERE id = ?',
    [passwordHash, mustChange ? 1 : 0, id],
  );
}

async function touchLogin(id) {
  await query('UPDATE users SET last_login_at = NOW() WHERE id = ?', [id]);
}

/** Save language and/or theme preference. */
async function setPreferences(id, { language, theme }) {
  const sets = [];
  const params = [];
  if (language) { sets.push('language = ?'); params.push(language); }
  if (theme) { sets.push('theme = ?'); params.push(theme); }
  if (!sets.length) return;
  await query(`UPDATE users SET ${sets.join(', ')} WHERE id = ?`, [...params, id]);
}

/**
 * Record the first sign-in. Returns true only for the request that actually
 * set it, so the "first sign-in" email can never be sent twice.
 */
async function markFirstLogin(id, now) {
  const r = await query('UPDATE users SET first_login_at = ? WHERE id = ? AND first_login_at IS NULL', [now, id]);
  return r.affectedRows === 1;
}

async function completeOnboarding(id, now) {
  await query('UPDATE users SET onboarding_completed_at = ? WHERE id = ? AND onboarding_completed_at IS NULL', [now, id]);
}

/** Claim the welcome email (true once per account). */
async function claimWelcomeEmail(id, now) {
  const r = await query('UPDATE users SET welcome_email_sent_at = ? WHERE id = ? AND welcome_email_sent_at IS NULL', [now, id]);
  return r.affectedRows === 1;
}

async function countByRole() {
  return query('SELECT role, COUNT(*) AS total, SUM(is_active) AS active FROM users GROUP BY role');
}

module.exports = {
  findByLogin, findById, findByIdWithHash, list, create, update, setActive, setPassword,
  touchLogin, countByRole, setPreferences, markFirstLogin, completeOnboarding, claimWelcomeEmail,
};
