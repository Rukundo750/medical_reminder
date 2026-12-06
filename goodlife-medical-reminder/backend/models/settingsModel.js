const { query } = require('../config/db');

async function all() {
  return query('SELECT setting_key, setting_value, description, updated_at FROM system_settings ORDER BY setting_key');
}

async function set(key, value, userId) {
  const r = await query(
    'UPDATE system_settings SET setting_value = ?, updated_by = ? WHERE setting_key = ?',
    [String(value), userId, key],
  );
  return r.affectedRows;
}

module.exports = { all, set };
