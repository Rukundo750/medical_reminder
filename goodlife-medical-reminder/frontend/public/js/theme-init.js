/*
 * Loaded synchronously in <head> (before CSS paints) so the saved theme and
 * language apply without a flash. Kept tiny and dependency-free.
 */
(function () {
  var root = document.documentElement;
  var theme = 'system';
  var lang = 'en';
  try {
    theme = localStorage.getItem('glmr.theme') || 'system';
    lang = localStorage.getItem('glmr.lang') || '';
  } catch (e) { /* storage blocked */ }
  if (!lang) {
    var nav = (navigator.language || 'en').slice(0, 2).toLowerCase();
    lang = ['en', 'rw', 'fr', 'sw'].indexOf(nav) >= 0 ? nav : 'en';
  }
  var dark = theme === 'dark'
    || (theme === 'system' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  root.setAttribute('data-bs-theme', dark ? 'dark' : 'light');
  root.setAttribute('data-theme-pref', theme);
  root.setAttribute('lang', lang);
}());
