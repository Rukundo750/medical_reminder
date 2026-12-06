/**
 * Date/time helpers.
 *
 * Convention (SRS section 9): every date/time is stored in the database as a
 * "local" value in the clinic time zone (APP_TIMEZONE), formatted
 * 'YYYY-MM-DD HH:MM:SS'. Arithmetic is done on these naive values by treating
 * them as UTC internally, which keeps calculations independent of the time
 * zone of the machine running the server.
 */
const env = require('../config/env');

const pad = (n) => String(n).padStart(2, '0');

const partsFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: env.timezone,
  year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit',
  hourCycle: 'h23',
});

/** Current date/time in the clinic time zone: 'YYYY-MM-DD HH:MM:SS'. */
function nowLocal(date = new Date()) {
  const p = Object.fromEntries(partsFormatter.formatToParts(date).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}:${p.second}`;
}

/** Today's date in the clinic time zone: 'YYYY-MM-DD'. */
function todayLocal(date = new Date()) {
  return nowLocal(date).slice(0, 10);
}

/** Parse a naive local value ('YYYY-MM-DD' or 'YYYY-MM-DD HH:MM[:SS]') into a Date used for arithmetic only. */
function parseNaive(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(String(value).trim());
  if (!m) throw new Error(`Invalid date/time value: ${value}`);
  const [, y, mo, d, h = '0', mi = '0', s = '0'] = m;
  const date = new Date(Date.UTC(+y, +mo - 1, +d, +h, +mi, +s));
  // Reject impossible dates such as 2026-02-30.
  if (date.getUTCMonth() !== +mo - 1 || date.getUTCDate() !== +d) {
    throw new Error(`Invalid date/time value: ${value}`);
  }
  return date;
}

function formatNaive(date) {
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())} `
    + `${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())}`;
}

function addMinutes(value, minutes) {
  return formatNaive(new Date(parseNaive(value).getTime() + minutes * 60000));
}

function addHours(value, hours) {
  return addMinutes(value, hours * 60);
}

/** Add days to a 'YYYY-MM-DD' date and return 'YYYY-MM-DD'. */
function addDays(dateStr, days) {
  return formatNaive(new Date(parseNaive(dateStr).getTime() + days * 86400000)).slice(0, 10);
}

/** Combine 'YYYY-MM-DD' and 'HH:MM[:SS]' into 'YYYY-MM-DD HH:MM:SS'. */
function combine(dateStr, timeStr) {
  const t = String(timeStr).length === 5 ? `${timeStr}:00` : String(timeStr);
  return formatNaive(parseNaive(`${dateStr} ${t}`));
}

/** Normalise user input ('YYYY-MM-DDTHH:MM' etc.) to 'YYYY-MM-DD HH:MM:SS'. */
function normalizeDateTime(value) {
  return formatNaive(parseNaive(value));
}

function isValidDate(value) {
  try {
    parseNaive(value);
    return /^\d{4}-\d{2}-\d{2}$/.test(String(value));
  } catch {
    return false;
  }
}

function isValidDateTime(value) {
  try {
    parseNaive(value);
    return true;
  } catch {
    return false;
  }
}

const INTL_LOCALES = { en: 'en-GB', rw: 'rw', fr: 'fr', sw: 'sw' };

/** Human-friendly label for messages, e.g. "Mon 07 Dec 2026, 14:30", in en/rw/fr/sw. */
function humanize(value, lang = 'en') {
  return new Intl.DateTimeFormat(INTL_LOCALES[lang] || 'en-GB', {
    timeZone: 'UTC', weekday: 'short', day: '2-digit', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).format(parseNaive(value));
}

function humanizeDate(value, lang = 'en') {
  return new Intl.DateTimeFormat(INTL_LOCALES[lang] || 'en-GB', {
    timeZone: 'UTC', weekday: 'short', day: '2-digit', month: 'short', year: 'numeric',
  }).format(parseNaive(value));
}

/** "+02:00" style offset of the clinic time zone right now (for the MySQL session). */
function utcOffset(date = new Date()) {
  const local = parseNaive(nowLocal(date)).getTime();
  const utc = Math.floor(date.getTime() / 1000) * 1000;
  const minutes = Math.round((local - utc) / 60000);
  const sign = minutes >= 0 ? '+' : '-';
  const abs = Math.abs(minutes);
  return `${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
}

module.exports = {
  nowLocal, todayLocal, parseNaive, formatNaive, addMinutes, addHours, addDays,
  combine, normalizeDateTime, isValidDate, isValidDateTime, humanize, humanizeDate, utcOffset,
};
