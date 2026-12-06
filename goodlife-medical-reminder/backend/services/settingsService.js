/** Cached access to admin-managed system settings. */
const settingsModel = require('../models/settingsModel');
const env = require('../config/env');
const { parseNumberList } = require('../utils/helpers');

const CACHE_MS = 30 * 1000;
let cache = null;
let cachedAt = 0;

const DEFAULTS = {
  appointment_reminder_hours: '24,2',
  refill_reminder_days: '3,0',
  refill_reminder_time: '09:00',
  reminder_grace_minutes: '120',
  unconfirmed_after_minutes: '60',
  sms_enabled: '1',
  email_enabled: '1',
  public_site_url: '',
  self_registration_enabled: '1',
};

/**
 * A shareable public address: http(s) only, and never a loopback / private
 * host, because a QR code pointing at "localhost" only works on this computer.
 */
function publicUrlProblem(value) {
  let url;
  try { url = new URL(value); } catch { return 'Enter a full web address, e.g. https://goodlife-clinics.onrender.com'; }
  if (!['http:', 'https:'].includes(url.protocol)) return 'The address must start with http:// or https://';
  const host = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (host === 'localhost' || host.endsWith('.localhost') || host === '0.0.0.0' || host === '::1'
      || /^127\./.test(host) || /^10\./.test(host) || /^192\.168\./.test(host) || /^172\.(1[6-9]|2\d|3[01])\./.test(host)) {
    return 'Use the public address of the deployed website, not localhost or a private network address';
  }
  if (url.username || url.password) return 'The address must not contain a username or password';
  return null;
}

/** "https://example.org/" -> "https://example.org" (query and fragment removed). */
function normalizeSiteUrl(value) {
  const url = new URL(value);
  return `${url.origin}${url.pathname.replace(/\/+$/, '')}`;
}

/** Validation rules for each setting (used by the admin settings form). */
const RULES = {
  appointment_reminder_hours: (v) => /^\d{1,3}(\s*,\s*\d{1,3})*$/.test(v) || 'Use whole hours separated by commas, e.g. 24,2',
  refill_reminder_days: (v) => /^\d{1,2}(\s*,\s*\d{1,2})*$/.test(v) || 'Use whole days separated by commas, e.g. 3,0',
  refill_reminder_time: (v) => /^([01]\d|2[0-3]):[0-5]\d$/.test(v) || 'Use HH:MM (24-hour) format',
  reminder_grace_minutes: (v) => (/^\d+$/.test(v) && +v >= 5 && +v <= 1440) || 'Enter minutes between 5 and 1440',
  unconfirmed_after_minutes: (v) => (/^\d+$/.test(v) && +v >= 5 && +v <= 1440) || 'Enter minutes between 5 and 1440',
  sms_enabled: (v) => ['0', '1'].includes(v) || 'Use 1 (on) or 0 (off)',
  email_enabled: (v) => ['0', '1'].includes(v) || 'Use 1 (on) or 0 (off)',
  self_registration_enabled: (v) => ['0', '1'].includes(v) || 'Use 1 (on) or 0 (off)',
  public_site_url: (v) => v === '' || publicUrlProblem(v) || true,
};

/** Value transformations applied before a valid setting is saved. */
const NORMALIZE = {
  public_site_url: (v) => (v ? normalizeSiteUrl(v) : ''),
};

async function getRaw() {
  if (cache && Date.now() - cachedAt < CACHE_MS) return cache;
  const rows = await settingsModel.all();
  cache = { ...DEFAULTS, ...Object.fromEntries(rows.map((r) => [r.setting_key, r.setting_value])) };
  cachedAt = Date.now();
  return cache;
}

/** Typed settings used by the reminder engine. */
async function get() {
  const s = await getRaw();
  return {
    appointmentReminderHours: parseNumberList(s.appointment_reminder_hours),
    refillReminderDays: parseNumberList(s.refill_reminder_days),
    refillReminderTime: s.refill_reminder_time,
    graceMinutes: Number(s.reminder_grace_minutes) || 120,
    unconfirmedAfterMinutes: Number(s.unconfirmed_after_minutes) || 60,
    smsEnabled: s.sms_enabled === '1',
    emailEnabled: s.email_enabled === '1',
    selfRegistration: s.self_registration_enabled === '1',
    siteUrl: await siteUrl(),
  };
}

/**
 * Public address of the website for QR codes and email links: the admin
 * setting, else PUBLIC_SITE_URL. Returns '' when neither is a valid public URL.
 */
async function siteUrl() {
  const s = await getRaw();
  for (const candidate of [s.public_site_url, env.publicSiteUrl]) {
    if (candidate && !publicUrlProblem(candidate)) return normalizeSiteUrl(candidate);
  }
  return '';
}

function invalidate() {
  cache = null;
}

module.exports = {
  get, getRaw, invalidate, siteUrl, publicUrlProblem, RULES, NORMALIZE,
};
