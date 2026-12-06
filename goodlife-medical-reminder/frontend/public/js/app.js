/**
 * App shell: loads the signed-in user, builds the role's navigation, and
 * routes #/hash URLs to view modules. Each user sees only the functions of
 * their role (SRS 4.3); the server enforces the same rules independently.
 */
import { api } from './core/api.js';
import { html, mount, $, spinner, errorBox, toast } from './core/ui.js';
import { initI18n, t } from './core/i18n.js';
import { mountSwitchers, onPreferenceChange, adoptAccountPreferences } from './core/prefs.js';
import { openShareModal } from './core/share.js';

const NAV = {
  admin: [
    ['dashboard', 'speedometer2', 'nav.dashboard'],
    ['users', 'people', 'nav.users'],
    ['patients', 'person-vcard', 'nav.patients'],
    ['appointments', 'calendar-event', 'nav.appointments'],
    ['medications', 'capsule', 'nav.medications'],
    ['reminders', 'alarm', 'nav.reminders'],
    ['notifications', 'send', 'nav.notificationLog'],
    ['activity', 'journal-text', 'nav.activity'],
    ['settings', 'gear', 'nav.settings'],
  ],
  doctor: [
    ['dashboard', 'speedometer2', 'nav.dashboard'],
    ['patients', 'person-vcard', 'nav.myPatients'],
    ['prescriptions', 'prescription2', 'nav.prescriptions'],
    ['appointments', 'calendar-event', 'nav.appointments'],
    ['reminders', 'alarm', 'nav.reminderRecords'],
    ['medications', 'capsule', 'nav.medications'],
  ],
  pharmacist: [
    ['dashboard', 'speedometer2', 'nav.dashboard'],
    ['refills', 'arrow-repeat', 'nav.refills'],
    ['prescriptions', 'prescription2', 'nav.prescriptions'],
    ['medications', 'capsule', 'nav.medications'],
  ],
  patient: [
    ['dashboard', 'house', 'nav.myDashboard'],
    ['my-medications', 'capsule', 'nav.myMedications'],
    ['appointments', 'calendar-event', 'nav.appointments'],
    ['refills', 'arrow-repeat', 'nav.refills'],
    ['notifications', 'bell', 'nav.notifications'],
    ['reminders', 'clock-history', 'nav.reminders'],
    ['profile', 'person', 'nav.profile'],
  ],
};

// route name -> view module (loaded on demand)
const VIEWS = {
  dashboard: './views/dashboard.js',
  users: './views/users.js',
  patients: './views/patients.js',
  prescriptions: './views/prescriptions.js',
  appointments: './views/appointments.js',
  refills: './views/refills.js',
  medications: './views/medications.js',
  'my-medications': './views/my-medications.js',
  reminders: './views/reminders.js',
  notifications: './views/notifications.js',
  activity: './views/activity.js',
  settings: './views/settings.js',
  profile: './views/profile.js',
  'change-password': './views/change-password.js',
};


let user = null;
const view = $('#view');

function allowedRoutes() {
  return new Set([...NAV[user.role].map(([r]) => r), 'change-password']);
}

function parseHash() {
  const [path, query = ''] = (window.location.hash.replace(/^#\/?/, '') || 'dashboard').split('?');
  const [name, ...params] = path.split('/');
  return { name, params, query: Object.fromEntries(new URLSearchParams(query)) };
}

function renderNav(active) {
  mount($('#nav-links'), NAV[user.role].map(([route, icon, label]) => html`
    <li class="nav-item"><a class="nav-link ${route === active ? 'active' : ''}" href="#/${route}"
      ${route === active ? html`aria-current="page"` : ''}><i class="bi bi-${icon}" aria-hidden="true"></i><span>${t(label)}</span></a></li>`));
}

export async function refreshBell() {
  if (user?.role !== 'patient' || user.must_change_password) return;
  try {
    const { count } = await api.get('/notifications/unread-count');
    const el = $('#bell-count');
    el.textContent = count > 99 ? '99+' : String(count);
    el.classList.toggle('d-none', !count);
    $('#bell').setAttribute('aria-label', t('app.notificationsUnread', { count }));
  } catch { /* non-critical */ }
}

async function route() {
  let { name, params, query } = parseHash();
  if (user.must_change_password) name = 'change-password';
  if (!allowedRoutes().has(name)) {
    name = 'dashboard';
    window.history.replaceState(null, '', '#/dashboard');
  }
  renderNav(name);
  closeSidebar();
  setTitle(name);

  mount(view, spinner());
  try {
    const mod = await import(VIEWS[name]);
    await mod.default({ el: view, user, params, query, refreshBell, setUser });
  } catch (err) {
    if (err.status === 401 || err.code === 'PASSWORD_CHANGE_REQUIRED') return;
    console.error(err);
    mount(view, errorBox(err));
  }
  view.focus({ preventScroll: true });
}

function setTitle(name) {
  const navItem = NAV[user.role].find(([r]) => r === name);
  const label = t(navItem ? navItem[2] : 'nav.changePassword');
  $('#topbar-title').textContent = label;
  document.title = `${label} · GoodLife Clinics`;
}

function openSidebar() {
  $('#sidebar').classList.add('show');
  $('#sidebar-toggle').setAttribute('aria-expanded', 'true');
}

function closeSidebar() {
  $('#sidebar').classList.remove('show');
  $('#sidebar-toggle').setAttribute('aria-expanded', 'false');
}

function setUser(next) {
  user = { ...user, ...next };
  maybeOnboard();
}

function renderUserChip() {
  $('#user-name').textContent = `${user.first_name} ${user.last_name}`;
  $('#user-initials').textContent = `${user.first_name[0] || ''}${user.last_name[0] || ''}`.toUpperCase();
  $('#user-role').textContent = t(`role.${user.role}`);
}

let onboardingShown = false;
async function maybeOnboard() {
  if (onboardingShown || !user.onboarding_required || user.must_change_password) return;
  onboardingShown = true;
  const { startOnboarding } = await import('./core/onboarding.js');
  startOnboarding(user, (updated) => { user = { ...user, ...updated }; });
}

async function init() {
  await initI18n();
  try {
    user = (await api.get('/auth/me')).user;
  } catch {
    window.location.replace('/login.html');
    return;
  }
  // The account's saved language / appearance apply on every device.
  await adoptAccountPreferences(user);
  onPreferenceChange(async (prefs) => {
    const res = await api.put('/auth/preferences', prefs);
    user = { ...user, language: res.user.language, theme: res.user.theme };
  });
  mountSwitchers();

  renderUserChip();
  if (user.role === 'patient') {
    $('#bell').classList.remove('d-none');
    $('#menu-profile').classList.remove('d-none');
  }

  $('#sidebar-toggle').addEventListener('click', () => ($('#sidebar').classList.contains('show') ? closeSidebar() : openSidebar()));
  $('#sidebar-backdrop').addEventListener('click', closeSidebar);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSidebar(); });
  $('#share-btn').addEventListener('click', openShareModal);
  $('#share-btn-side').addEventListener('click', () => { closeSidebar(); openShareModal(); });
  $('#logout-btn').addEventListener('click', async () => {
    try { await api.post('/auth/logout'); } catch { /* ignore */ }
    window.location.replace('/login.html?logout=1');
  });
  window.addEventListener('hashchange', route);
  // Re-render the current page in the newly chosen language.
  window.addEventListener('glmr:langchange', () => {
    renderUserChip();
    route();
    refreshBell();
  });

  await route();
  refreshBell();
  setInterval(refreshBell, 60000);
  maybeOnboard();
}

window.addEventListener('unhandledrejection', (e) => {
  if (e.reason?.status === 401) return;
  if (e.reason?.message) toast(e.reason.message, 'error');
});

init();
