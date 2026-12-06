const { query, queryOne } = require('../config/db');
const { likeEscape } = require('../utils/helpers');

async function create({ userId, action, entityType, entityId, details, ipAddress }) {
  await query(
    `INSERT INTO activity_logs (user_id, action, entity_type, entity_id, details, ip_address)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [userId || null, action, entityType || null, entityId || null,
      details ? String(details).slice(0, 1000) : null, ipAddress || null],
  );
}

async function list({ userId, action, search, from, to, limit, offset }) {
  const where = [];
  const params = [];
  if (userId) { where.push('l.user_id = ?'); params.push(userId); }
  if (action) { where.push('l.action = ?'); params.push(action); }
  if (search) {
    const s = likeEscape(search);
    where.push('(l.action LIKE ? OR l.details LIKE ? OR u.username LIKE ?)');
    params.push(s, s, s);
  }
  if (from) { where.push('l.created_at >= ?'); params.push(from); }
  if (to) { where.push('l.created_at <= ?'); params.push(to); }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const rows = await query(
    `SELECT l.*, u.username, u.role, u.first_name, u.last_name
       FROM activity_logs l LEFT JOIN users u ON u.id = l.user_id
       ${whereSql}
      ORDER BY l.created_at DESC, l.id DESC LIMIT ? OFFSET ?`,
    [...params, limit, offset],
  );
  const total = await queryOne(
    `SELECT COUNT(*) AS total FROM activity_logs l LEFT JOIN users u ON u.id = l.user_id ${whereSql}`,
    params,
  );
  return { rows, total: total.total };
}

async function summary(since) {
  return query(
    `SELECT action, COUNT(*) AS total FROM activity_logs WHERE created_at >= ?
      GROUP BY action ORDER BY total DESC LIMIT 10`,
    [since],
  );
}

module.exports = { create, list, summary };
