/**
 * Language and appearance switchers, shared by the public pages and the app.
 * Preferences are kept in localStorage (works before sign-in) and, for a
 * signed-in user, saved to their account so they follow them across devices.
 */
import { LANGUAGES, t, getLang, setLanguage, applyTranslations } from './i18n.js';

const THEME_KEY = 'glmr.theme';
const THEMES = [
  { code: 'light', icon: 'sun', key: 'theme.light' },
  { code: 'dark', icon: 'moon-stars', key: 'theme.dark' },
  { code: 'system', icon: 'circle-half', key: 'theme.system' },
];

let saveToAccount = null; // set by the app shell: (prefs) => Promise

export function onPreferenceChange(fn) {
  saveToAccount = fn;
}

export function getThemePref() {
  try { return localStorage.getItem(THEME_KEY) || 'system'; } catch { return 'system'; }
}

const media = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

function resolve(pref) {
  if (pref === 'dark' || pref === 'light') return pref;
  return media && media.matches ? 'dark' : 'light';
}

export function applyTheme(pref = getThemePref()) {
  const root = document.documentElement;
  root.setAttribute('data-bs-theme', resolve(pref));
  root.setAttribute('data-theme-pref', pref);
  document.querySelectorAll('[data-theme-option]').forEach((el) => {
    const active = el.dataset.themeOption === pref;
    el.classList.toggle('active', active);
    el.setAttribute('aria-checked', active ? 'true' : 'false');
  });
  const current = THEMES.find((x) => x.code === pref) || THEMES[2];
  document.querySelectorAll('[data-theme-icon]').forEach((el) => { el.className = `bi bi-${current.icon}`; });
}

export function setTheme(pref, { persist = true, sync = true } = {}) {
  const value = THEMES.some((x) => x.code === pref) ? pref : 'system';
  if (persist) { try { localStorage.setItem(THEME_KEY, value); } catch { /* ignore */ } }
  applyTheme(value);
  if (sync && saveToAccount) saveToAccount({ theme: value }).catch(() => {});
}

if (media) media.addEventListener('change', () => { if (getThemePref() === 'system') applyTheme('system'); });

/** Use the account's saved preferences after sign-in (they win over this browser's). */
export async function adoptAccountPreferences(user) {
  if (user.theme) setTheme(user.theme, { sync: false });
  if (user.language && user.language !== getLang()) await setLanguage(user.language);
}

function switcherMarkup({ compact }) {
  const langItems = LANGUAGES.map((l) => `
      <li><button type="button" class="dropdown-item d-flex justify-content-between align-items-center gap-3" data-lang-option="${l.code}" lang="${l.code}">
        <span>${l.name}</span><span class="text-body-secondary small">${l.short}</span></button></li>`).join('');
  const themeItems = THEMES.map((x) => `
      <li><button type="button" class="dropdown-item d-flex align-items-center gap-2" role="menuitemradio" data-theme-option="${x.code}">
        <i class="bi bi-${x.icon}" aria-hidden="true"></i><span data-i18n="${x.key}"></span></button></li>`).join('');
  return `
  <div class="dropdown">
    <button type="button" class="btn btn-icon btn-ghost dropdown-toggle no-caret d-flex align-items-center gap-1" data-bs-toggle="dropdown"
      aria-expanded="false" data-i18n-aria="lang.choose" data-i18n-title="lang.choose">
      <i class="bi bi-translate" aria-hidden="true"></i>
      <span class="small fw-semibold" data-lang-current="short"></span>
    </button>
    <ul class="dropdown-menu dropdown-menu-end">
      <li><h6 class="dropdown-header" data-i18n="lang.choose"></h6></li>${langItems}
    </ul>
  </div>
  <div class="dropdown">
    <button type="button" class="btn btn-icon btn-ghost dropdown-toggle no-caret" data-bs-toggle="dropdown" aria-expanded="false"
      data-i18n-aria="theme.choose" data-i18n-title="theme.choose">
      <i data-theme-icon class="bi bi-circle-half" aria-hidden="true"></i>${compact ? '' : ''}
    </button>
    <ul class="dropdown-menu dropdown-menu-end" role="menu">
      <li><h6 class="dropdown-header" data-i18n="theme.choose"></h6></li>${themeItems}
    </ul>
  </div>`;
}

/** Render switchers into every [data-prefs] placeholder inside root and wire them up. */
export function mountSwitchers(root = document, { compact = false } = {}) {
  root.querySelectorAll('[data-prefs]').forEach((host) => {
    host.classList.add('d-flex', 'align-items-center', 'gap-1');
    host.innerHTML = switcherMarkup({ compact });
    host.querySelectorAll('[data-lang-option]').forEach((btn) => btn.addEventListener('click', async () => {
      const code = btn.dataset.langOption;
      await setLanguage(code);
      if (saveToAccount) saveToAccount({ language: code }).catch(() => {});
    }));
    host.querySelectorAll('[data-theme-option]').forEach((btn) => btn.addEventListener('click', () => setTheme(btn.dataset.themeOption)));
    applyTranslations(host);
  });
  applyTheme();
}

export { t };
