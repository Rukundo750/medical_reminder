/** Homepage: language/theme switchers, session-aware buttons and the share section. */
import { initI18n, t } from './core/i18n.js';
import { mountSwitchers } from './core/prefs.js';
import { loadPublicConfig, renderShare } from './core/share.js';

function setTexts() {
  document.title = t('home.title.page');
  document.getElementById('footer-rights').textContent = t('footer.rights', { year: new Date().getFullYear() });
}

async function init() {
  await initI18n();
  mountSwitchers();
  setTexts();
  window.addEventListener('glmr:langchange', setTexts);

  // Close the mobile menu after following an in-page link.
  document.querySelectorAll('#site-nav a[href^="#"]').forEach((a) => a.addEventListener('click', () => {
    const nav = document.getElementById('site-nav');
    if (nav.classList.contains('show')) window.bootstrap.Collapse.getOrCreateInstance(nav).hide();
  }));

  const [config, session] = await Promise.all([
    loadPublicConfig(),
    fetch('/api/auth/session', { credentials: 'same-origin' }).then((r) => r.json()).catch(() => ({})),
  ]);

  if (config.selfRegistration === false) {
    document.querySelectorAll('[data-register]').forEach((el) => el.classList.add('d-none'));
  }
  if (session.user) {
    document.querySelectorAll('[data-guest]').forEach((el) => el.classList.add('d-none'));
    document.querySelectorAll('[data-member]').forEach((el) => el.classList.remove('d-none'));
  }
  renderShare({
    qrHost: document.getElementById('share-qr'),
    actionsHost: document.getElementById('share-actions'),
    siteUrl: config.siteUrl,
  });
}

init();
