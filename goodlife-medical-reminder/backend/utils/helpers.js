const crypto = require('crypto');

/** Generate a readable temporary password that satisfies the password policy. */
function generateTempPassword() {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnpqrstuvwxyz';
  const digits = '23456789';
  const symbols = '@#$%&*!';
  const pick = (set) => set[crypto.randomInt(set.length)];
  const chars = [pick(upper), pick(lower), pick(digits), pick(symbols)];
  const all = upper + lower + digits;
  while (chars.length < 12) chars.push(pick(all));
  // Fisher-Yates shuffle
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

/** Parse ?page=&limit= into safe numbers. */
function pagination(query, defaultLimit = 25) {
  const limit = Math.min(Math.max(parseInt(query.limit, 10) || defaultLimit, 1), 100);
  const page = Math.max(parseInt(query.page, 10) || 1, 1);
  return { limit, page, offset: (page - 1) * limit };
}

/** Wrap rows + total into a consistent paged response. */
function paged(rows, total, { page, limit }) {
  return { data: rows, pagination: { page, limit, total, pages: Math.ceil(total / limit) || 1 } };
}

/** Escape LIKE wildcards in user search input. */
function likeEscape(value) {
  return `%${String(value).replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

/** Turn a list like "24,2" into sorted unique non-negative numbers. */
function parseNumberList(value) {
  return [...new Set(String(value || '')
    .split(',')
    .map((v) => Number(v.trim()))
    .filter((n) => Number.isFinite(n) && n >= 0))]
    .sort((a, b) => b - a);
}

module.exports = { generateTempPassword, pagination, paged, likeEscape, parseNumberList };
