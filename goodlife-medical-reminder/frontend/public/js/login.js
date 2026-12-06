import { api } from './core/api.js';
import { initI18n, t, getLang, hasExplicitLang } from './core/i18n.js';
import { mountSwitchers } from './core/prefs.js';
import { loadPublicConfig } from './core/share.js';

const form = document.getElementById('login-form');
const alertBox = document.getElementById('login-alert');
const btn = document.getElementById('login-btn');
const pw = document.getElementById('password');
const toggle = document.getElementById('toggle-pw');
let alertKey = null;

function showAlert(message, type = 'danger', key = null) {
  alertKey = key;
  alertBox.className = `alert alert-${type}`;
  alertBox.textContent = key ? t(key) : message;
}

function setTexts() {
  document.title = t('login.title.page');
  if (alertKey) alertBox.textContent = t(alertKey);
  toggle.setAttribute('aria-label', t(pw.type === 'password' ? 'login.show' : 'login.hide'));
}

async function init() {
  await initI18n();
  mountSwitchers();
  setTexts();
  window.addEventListener('glmr:langchange', setTexts);

  const params = new URLSearchParams(window.location.search);
  if (params.get('expired')) showAlert('', 'warning', 'login.expired');
  if (params.get('logout')) showAlert('', 'success', 'login.loggedOut');

  // Already signed in? Go straight to the app.
  api.get('/auth/session').then((res) => { if (res.user) window.location.replace('/app.html'); }).catch(() => {});

  loadPublicConfig().then((cfg) => {
    if (cfg.selfRegistration === false) document.getElementById('register-hint').classList.add('d-none');
  });

  // Demo accounts are listed only when running locally (never on the deployed site).
  if (['localhost', '127.0.0.1'].includes(window.location.hostname)) {
    const box = document.getElementById('demo-box');
    box.classList.remove('d-none');
    for (const name of ['admin', 'dr.mugisha', 'pharm.keza', 'jdoe']) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn btn-sm btn-light';
      b.textContent = name;
      b.addEventListener('click', () => { form.identifier.value = name; pw.value = 'Password@123'; pw.focus(); });
      document.getElementById('demo-users').appendChild(b);
    }
  }
}

toggle.addEventListener('click', () => {
  const show = pw.type === 'password';
  pw.type = show ? 'text' : 'password';
  toggle.innerHTML = `<i class="bi bi-eye${show ? '-slash' : ''}" aria-hidden="true"></i>`;
  toggle.setAttribute('aria-label', t(show ? 'login.hide' : 'login.show'));
});

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const identifier = form.identifier.value.trim();
  const password = pw.value;
  if (!identifier || !password) {
    showAlert('', 'danger', 'login.required');
    return;
  }
  btn.disabled = true;
  try {
    const body = { identifier, password };
    if (hasExplicitLang()) body.language = getLang(); // adopted on the very first sign-in
    await api.post('/auth/login', body);
    window.location.replace('/app.html');
  } catch (err) {
    showAlert(err.message);
    pw.value = '';
    pw.focus();
  } finally {
    btn.disabled = false;
  }
});

init();
