/**
 * Server-side translations (English, Kinyarwanda, French, Kiswahili).
 *
 *  - tpl(lang, key, vars)      message templates for reminders and emails
 *  - translate(lang, message)  API response messages (written in English in
 *                              the code; translated on the way out)
 *  - middleware                picks the request language and wraps res.json
 */
const LOCALES = {
  en: require('./locales/en'),
  rw: require('./locales/rw'),
  fr: require('./locales/fr'),
  sw: require('./locales/sw'),
};

const SUPPORTED = Object.keys(LOCALES);
const DEFAULT_LANG = 'en';

/** Intl locale used for dates in each language. */
const INTL_LOCALE = { en: 'en-GB', rw: 'rw', fr: 'fr', sw: 'sw' };

function normalize(lang) {
  const code = String(lang || '').trim().toLowerCase().slice(0, 2);
  if (code === 'ki') return 'rw'; // tolerate "kin"/"kinyarwanda"
  return SUPPORTED.includes(code) ? code : DEFAULT_LANG;
}

function fill(text, vars = {}) {
  return text.replace(/\{(\w+)\}/g, (m, k) => (vars[k] === undefined || vars[k] === null ? m : String(vars[k])));
}

/** Template text in a language, falling back to English. */
function tpl(lang, key, vars) {
  const l = normalize(lang);
  const text = LOCALES[l].templates[key] ?? LOCALES.en.templates[key];
  if (text === undefined) throw new Error(`Missing i18n template "${key}"`);
  return fill(text, vars);
}

// English patterns that contain variables, compiled once: "{label} is required." → /^(.+) is required\.$/
const PATTERNS = Object.keys(LOCALES.fr.patterns).map((source) => {
  const names = [];
  const rx = source.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\\?\{(\w+)\\?\}/g, (m, n) => {
    names.push(n);
    return n === 'count' || n === 'max' || n === 'min' ? '(\\d+)' : '(.+?)';
  });
  return { source, names, regex: new RegExp(`^${rx}$`) };
});

/** Translate an English API message into `lang`; unknown messages are returned unchanged. */
function translate(lang, message) {
  const l = normalize(lang);
  if (l === 'en' || typeof message !== 'string' || !message) return message;
  const loc = LOCALES[l];
  if (loc.messages[message]) return loc.messages[message];
  for (const p of PATTERNS) {
    const m = p.regex.exec(message);
    if (!m || !loc.patterns[p.source]) continue;
    const vars = {};
    p.names.forEach((n, i) => {
      const value = m[i + 1];
      if (n === 'label') vars[n] = loc.labels?.[value] ?? value;
      else if (n === 'status') vars[n] = loc.statuses?.[value.replace(/_/g, ' ')] ?? value;
      else vars[n] = value;
    });
    return fill(loc.patterns[p.source], vars);
  }
  return message;
}

/** Language of the request: explicit X-Lang header, then the user's saved preference. */
function requestLanguage(req) {
  const header = req.get('x-lang');
  if (header) return normalize(header);
  if (req.user?.language) return normalize(req.user.language);
  return DEFAULT_LANG;
}

/**
 * Express middleware: translate `message` and `errors[].message` in every
 * JSON response. Data fields are never touched.
 */
function middleware(req, res, next) {
  const json = res.json.bind(res);
  res.json = (body) => {
    const lang = requestLanguage(req);
    if (lang !== 'en' && body && typeof body === 'object' && !Array.isArray(body)) {
      const out = { ...body };
      if (typeof out.message === 'string') out.message = translate(lang, out.message);
      if (Array.isArray(out.errors)) {
        out.errors = out.errors.map((e) => (e && typeof e.message === 'string' ? { ...e, message: translate(lang, e.message) } : e));
      }
      return json(out);
    }
    return json(body);
  };
  next();
}

function intlLocale(lang) {
  return INTL_LOCALE[normalize(lang)];
}

module.exports = {
  SUPPORTED, DEFAULT_LANG, LOCALES, normalize, tpl, translate, requestLanguage, middleware, intlLocale,
};
