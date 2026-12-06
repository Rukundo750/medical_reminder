/** Public patient self-registration. */
import { api } from './core/api.js';
import { initI18n, t, getLang, setLanguage } from './core/i18n.js';
import { mountSwitchers } from './core/prefs.js';
import { loadPublicConfig } from './core/share.js';

const form = document.getElementById('reg-form');
const alertBox = document.getElementById('reg-alert');
const btn = document.getElementById('reg-btn');
const langSelect = document.getElementById('language');

function showAlert(message, type = 'danger') {
  alertBox.className = `alert alert-${type}`;
  alertBox.textContent = message;
  alertBox.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

function clearErrors() {
  form.querySelectorAll('.is-invalid').forEach((el) => el.classList.remove('is-invalid'));
}

function fieldError(name, message) {
  const input = form.elements[name];
  if (!input) return false;
  input.classList.add('is-invalid');
  const feedback = input.closest('.col-sm-6, .form-check')?.querySelector('.invalid-feedback');
  if (feedback) feedback.textContent = message;
  return true;
}

function strength(value) {
  let score = 0;
  if (value.length >= 8) score += 1;
  if (/[a-z]/.test(value) && /[A-Z]/.test(value)) score += 1;
  if (/\d/.test(value)) score += 1;
  if (value.length >= 12 || /[^A-Za-z0-9]/.test(value)) score += 1;
  return score;
}

function updateMeter() {
  const value = form.password.value;
  const s = strength(value);
  const meter = document.getElementById('pw-meter');
  const colors = ['#dc3545', '#dc3545', '#fd7e14', '#198754', '#198754'];
  meter.style.width = value ? `${(s / 4) * 100}%` : '0';
  meter.style.background = colors[s];
  document.getElementById('pw-label').textContent = value
    ? t(s <= 1 ? 'register.weak' : s === 2 ? 'register.fair' : 'register.strong') : '';
}

async function init() {
  await initI18n();
  mountSwitchers();
  document.title = t('register.title.page');
  langSelect.value = getLang();
  window.addEventListener('glmr:langchange', (e) => {
    document.title = t('register.title.page');
    langSelect.value = e.detail.lang;
    updateMeter();
  });
  // Choosing the message language also switches the page language.
  langSelect.addEventListener('change', () => setLanguage(langSelect.value));

  const [cfg, session] = await Promise.all([loadPublicConfig(), api.get('/auth/session').catch(() => ({}))]);
  if (session.user) { window.location.replace('/app.html'); return; }
  if (cfg.selfRegistration === false) {
    form.classList.add('d-none');
    showAlert(t('register.closed'), 'info');
  }
}

form.password.addEventListener('input', updateMeter);

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  clearErrors();
  alertBox.className = 'alert d-none';

  const data = Object.fromEntries(new FormData(form).entries());
  data.accept_privacy = form.accept_privacy.checked;
  for (const key of ['phone', 'date_of_birth', 'gender']) if (!data[key]) delete data[key];

  if (data.password !== data.confirm_password) {
    fieldError('confirm_password', t('register.mismatch'));
    form.confirm_password.focus();
    return;
  }

  btn.disabled = true;
  try {
    await api.post('/auth/register', data);
    window.location.replace('/app.html');
  } catch (err) {
    let focused = false;
    for (const fe of err.errors || []) {
      if (fieldError(fe.field, fe.message) && !focused) { form.elements[fe.field].focus(); focused = true; }
    }
    showAlert(err.message);
  } finally {
    btn.disabled = false;
  }
});

init();
