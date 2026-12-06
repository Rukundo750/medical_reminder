/**
 * Client-side translations (en, rw, fr, sw).
 *
 *   await initI18n()           load the saved / browser language
 *   t('nav.dashboard')         translated text ({name} placeholders supported)
 *   applyTranslations(root)    fill elements marked with data-i18n attributes:
 *       data-i18n="key"              -> textContent
 *       data-i18n-placeholder="key"  -> placeholder
 *       data-i18n-aria="key"         -> aria-label
 *       data-i18n-title="key"        -> title
 *   setLanguage('fr')          switch, save and re-apply (fires "glmr:langchange")
 */
export const LANGUAGES = [
  { code: 'en', name: 'English', short: 'EN' },
  { code: 'rw', name: 'Ikinyarwanda', short: 'RW' },
  { code: 'fr', name: 'Français', short: 'FR' },
  { code: 'sw', name: 'Kiswahili', short: 'SW' },
];
const CODES = LANGUAGES.map((l) => l.code);
const STORAGE_KEY = 'glmr.lang';

let lang = 'en';
let dict = {};
let fallback = {};

export function normalizeLang(value) {
  const code = String(value || '').slice(0, 2).toLowerCase();
  return CODES.includes(code) ? code : 'en';
}

function stored() {
  try { return localStorage.getItem(STORAGE_KEY); } catch { return null; }
}

/** Site dictionary + in-app dictionary of one language, merged. */
async function load(code) {
  const [site, app] = await Promise.all([import(`../i18n/${code}.js`), import(`../i18n/app/${code}.js`)]);
  return { ...site.default, ...app.default };
}

export async function initI18n(preferred) {
  lang = normalizeLang(preferred || stored() || document.documentElement.lang || navigator.language);
  fallback = await load('en');
  dict = lang === 'en' ? fallback : await load(lang);
  document.documentElement.lang = lang;
  applyTranslations();
  return lang;
}

export function getLang() {
  return lang;
}

/** True when the user picked a language explicitly (sent at first sign-in). */
export function hasExplicitLang() {
  return Boolean(stored());
}

export function t(key, vars) {
  let text = dict[key] ?? fallback[key];
  if (text === undefined) return key;
  if (vars) text = text.replace(/\{(\w+)\}/g, (m, k) => (vars[k] === undefined ? m : String(vars[k])));
  return text;
}

export function applyTranslations(root = document) {
  root.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
  root.querySelectorAll('[data-i18n-placeholder]').forEach((el) => { el.placeholder = t(el.dataset.i18nPlaceholder); });
  root.querySelectorAll('[data-i18n-aria]').forEach((el) => { el.setAttribute('aria-label', t(el.dataset.i18nAria)); });
  root.querySelectorAll('[data-i18n-title]').forEach((el) => { el.title = t(el.dataset.i18nTitle); });
  root.querySelectorAll('[data-lang-current]').forEach((el) => {
    el.textContent = LANGUAGES.find((l) => l.code === lang)[el.dataset.langCurrent === 'short' ? 'short' : 'name'];
  });
  root.querySelectorAll('[data-lang-option]').forEach((el) => {
    const active = el.dataset.langOption === lang;
    el.classList.toggle('active', active);
    el.setAttribute('aria-current', active ? 'true' : 'false');
  });
}

export async function setLanguage(code, { persist = true } = {}) {
  const next = normalizeLang(code);
  if (persist) { try { localStorage.setItem(STORAGE_KEY, next); } catch { /* ignore */ } }
  if (next === lang) return lang;
  dict = next === 'en' ? fallback : await load(next);
  lang = next;
  document.documentElement.lang = lang;
  applyTranslations();
  window.dispatchEvent(new CustomEvent('glmr:langchange', { detail: { lang } }));
  return lang;
}

// ---- Dates -------------------------------------------------------------------
// Browsers often lack Kinyarwanda date data, so it is formatted by hand.
const RW_MONTHS = ['Mutarama', 'Gashyantare', 'Werurwe', 'Mata', 'Gicurasi', 'Kamena', 'Nyakanga',
  'Kanama', 'Nzeri', 'Ukwakira', 'Ugushyingo', 'Ukuboza'];
const RW_DAYS = ['Ku cyumweru', 'Kuwa mbere', 'Kuwa kabiri', 'Kuwa gatatu', 'Kuwa kane', 'Kuwa gatanu', 'Kuwa gatandatu'];
const INTL = { en: 'en-GB', fr: 'fr-FR', sw: 'sw' };

/** Parse "YYYY-MM-DD[ HH:MM[:SS]]" (clinic-local, naive) without time-zone shifts. */
function parts(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?/.exec(String(value || ''));
  if (!m) return null;
  return { y: +m[1], mo: +m[2], d: +m[3], h: m[4], mi: m[5], date: new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0))) };
}

export function formatDate(value, { weekday = false } = {}) {
  const p = parts(value);
  if (!p) return value ? String(value) : '';
  if (lang === 'rw') {
    return `${weekday ? `${RW_DAYS[p.date.getUTCDay()]}, ` : ''}${p.d} ${RW_MONTHS[p.mo - 1]} ${p.y}`;
  }
  return new Intl.DateTimeFormat(INTL[lang] || 'en-GB', {
    timeZone: 'UTC', day: '2-digit', month: 'short', year: 'numeric', ...(weekday ? { weekday: 'short' } : {}),
  }).format(p.date);
}

export function formatDateTime(value, opts) {
  const p = parts(value);
  if (!p) return value ? String(value) : '';
  return p.h ? `${formatDate(value, opts)}, ${p.h}:${p.mi}` : formatDate(value, opts);
}
