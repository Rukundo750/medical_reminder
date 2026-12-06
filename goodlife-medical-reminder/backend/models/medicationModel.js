const { query, queryOne } = require('../config/db');
const { likeEscape } = require('../utils/helpers');

async function list({ search, availableOnly }) {
  const where = [];
  const params = [];
  if (availableOnly) where.push('is_available = 1');
  if (search) {
    const s = likeEscape(search);
    where.push('(name LIKE ? OR generic_name LIKE ?)');
    params.push(s, s);
  }
  return query(
    `SELECT m.*,
            (SELECT COUNT(*) FROM prescriptions p WHERE p.medication_id = m.id AND p.status = 'active') AS active_prescriptions
       FROM medications m
       ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
      ORDER BY name, strength`,
    params,
  );
}

async function findById(id) {
  return queryOne('SELECT * FROM medications WHERE id = ?', [id]);
}

async function create(data) {
  const r = await query(
    `INSERT INTO medications (name, generic_name, form, strength, description, stock_quantity, is_available)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [data.name, data.generic_name || null, data.form || null, data.strength || null,
      data.description || null, data.stock_quantity ?? null,
      data.is_available === undefined ? 1 : (data.is_available ? 1 : 0)],
  );
  return r.insertId;
}

async function update(id, data, allowedFields) {
  const fields = allowedFields.filter((f) => data[f] !== undefined);
  if (!fields.length) return;
  const values = fields.map((f) => {
    if (f === 'is_available') return data[f] ? 1 : 0;
    return data[f] === '' ? null : data[f];
  });
  await query(`UPDATE medications SET ${fields.map((f) => `${f} = ?`).join(', ')} WHERE id = ?`, [...values, id]);
}

async function countAvailable() {
  return queryOne('SELECT COUNT(*) AS total, SUM(is_available) AS available FROM medications');
}

module.exports = { list, findById, create, update, countAvailable };
