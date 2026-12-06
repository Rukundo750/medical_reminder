/**
 * API integration tests covering the SRS section 10 test table.
 * Requires the server running against the DEMO database (npm run db:setup, then npm start).
 * Run:  npm run test:api      (creates test records; run npm run db:setup afterwards for clean demo data)
 */
const BASE = process.env.API_URL || 'http://localhost:5000/api';
const TZ = process.env.APP_TIMEZONE || 'Africa/Kigali';
let pass = 0, fail = 0;
function check(name, cond, extra = '') {
  if (cond) { pass++; console.log('  PASS', name); } else { fail++; console.log('  FAIL', name, extra); }
}
async function client(identifier, password = 'Password@123') {
  let cookie = '';
  const call = async (method, path, body) => {
    const res = await fetch(BASE + path, {
      method, headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: body ? JSON.stringify(body) : undefined,
    });
    const sc = res.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    let json = null; try { json = await res.json(); } catch {}
    return { status: res.status, body: json };
  };
  const login = await call('POST', '/auth/login', { identifier, password });
  return { call, login };
}

const today = new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
const plusDays = (n) => { const d = new Date(today + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

console.log('Authentication');
const bad = await client('admin', 'wrong');
check('invalid login rejected (401)', bad.login.status === 401);
const admin = await client('admin');
check('valid admin login', admin.login.status === 200 && admin.login.body.user.role === 'admin');
const doc = await client('dr.mugisha');
const doc2 = await client('dr.uwase');
const pharm = await client('pharm.keza');
const pat = await client('jdoe');
const pat2 = await client('asmith');
check('all four roles log in', [doc, pharm, pat].every((c) => c.login.status === 200));
check('unauthenticated request blocked', (await fetch(BASE + '/dashboard')).status === 401);

console.log('Role restrictions');
check('patient cannot list users', (await pat.call('GET', '/users')).status === 403);
check('pharmacist cannot create prescription', (await pharm.call('POST', '/prescriptions', {})).status === 403);
check('doctor cannot create staff', (await doc.call('POST', '/users', {})).status === 403);
check('doctor 2 cannot view doctor 1 patient', (await doc2.call('GET', '/patients/1')).status === 403);
check('patient sees only own prescriptions', (await pat.call('GET', '/prescriptions')).body.data.every((p) => p.patient_id === 1));
check('patient cannot see other reminder list via patient_id', (await pat.call('GET', '/reminders?patient_id=2')).body.data.every((r) => r.patient_id === 1));

console.log('Patient registration');
const reg = await admin.call('POST', '/patients', {
  username: 'testpatient' + Date.now() % 100000, email: `tp${Date.now()}@example.test`, first_name: 'Test', last_name: 'Patient',
  phone: '+250788999999', assigned_doctor_id: 1, date_of_birth: '1990-01-01', gender: 'female',
});
check('patient registered (201) with temp password', reg.status === 201 && reg.body.temporaryPassword && reg.body.data.patient_number, JSON.stringify(reg.body));
const newPid = reg.body.data?.id;
const newPat = await client(reg.body.data.username, reg.body.temporaryPassword);
check('new patient logs in with temp password', newPat.login.status === 200 && newPat.login.body.user.must_change_password);
check('blocked until password changed', (await newPat.call('GET', '/dashboard')).status === 403);
const cp = await newPat.call('POST', '/auth/change-password', { current_password: reg.body.temporaryPassword, new_password: 'NewPass123', confirm_password: 'NewPass123' });
check('password changed', cp.status === 200, JSON.stringify(cp.body));
check('dashboard accessible after change', (await newPat.call('GET', '/dashboard')).status === 200);

console.log('Input validation');
const inv = await admin.call('POST', '/patients', { username: 'x', email: 'not-an-email', first_name: '', last_name: 'A1<script>' });
check('invalid patient rejected (422) with field errors', inv.status === 422 && inv.body.errors.length >= 3, JSON.stringify(inv.body));
const badRx = await doc.call('POST', '/prescriptions', { patient_id: newPid, medication_id: 1, dosage: '1', frequency: 'x', start_date: '2026-02-30', dose_times: ['25:00'] });
check('invalid prescription rejected', badRx.status === 422, JSON.stringify(badRx.body));

console.log('Prescription + medication scheduling');
const nowK = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date());
const [h, m] = nowK.split(':').map(Number);
const t = (mins) => { const x = h * 60 + m + mins; return `${String(Math.floor(((x % 1440) + 1440) % 1440 / 60)).padStart(2, '0')}:${String(((x % 60) + 60) % 60).padStart(2, '0')}`; };
const doseNow = t(0); const doseLater = t(180);
const rx = await doc.call('POST', '/prescriptions', {
  patient_id: newPid, medication_id: 4, dosage: '1 tablet', frequency: 'Twice daily', start_date: today,
  instructions: 'After food', quantity_prescribed: 10, refills_allowed: 2, dose_times: [doseNow, doseLater],
});
check('doctor creates prescription', rx.status === 201, JSON.stringify(rx.body));
check('correct dose times stored', JSON.stringify(rx.body.data?.dose_times) === JSON.stringify([doseNow, doseLater].sort()));
check('other doctor cannot prescribe for this patient', (await doc2.call('POST', '/prescriptions', { patient_id: newPid, medication_id: 4, dosage: '1', frequency: 'x', start_date: today, dose_times: ['08:00'] })).status === 403);

console.log('Appointment scheduling');
const appt = await doc.call('POST', '/appointments', { patient_id: newPid, appointment_datetime: `${plusDays(0)}T${t(90)}`, reason: 'Check-up' });
check('appointment saved', appt.status === 201, JSON.stringify(appt.body));
const pastAppt = await doc.call('POST', '/appointments', { patient_id: newPid, appointment_datetime: `${plusDays(-1)} 10:00`, reason: 'Past' });
check('past appointment rejected', pastAppt.status === 422);
const appt2 = await doc.call('POST', '/appointments', { patient_id: newPid, appointment_datetime: `${plusDays(2)} 10:00`, reason: 'To cancel' });
const cancel = await doc.call('PATCH', `/appointments/${appt2.body.data.id}/cancel`, { cancellation_reason: 'Doctor unavailable' });
check('appointment cancelled', cancel.status === 200 && cancel.body.data.status === 'cancelled');

console.log('Refill scheduling');
const rf = await pharm.call('POST', '/refills', { prescription_id: rx.body.data.id, expected_refill_date: today, supply_days: 5 });
check('refill recorded', rf.status === 201, JSON.stringify(rf.body));
const rfPast = await pharm.call('POST', '/refills', { prescription_id: rx.body.data.id, expected_refill_date: plusDays(-3) });
check('past refill date rejected', rfPast.status === 422);

console.log('Scheduler: reminders + notifications');
const run1 = await admin.call('POST', '/admin/scheduler/run');
check('scheduler run ok', run1.status === 200, JSON.stringify(run1.body));
console.log('    ', JSON.stringify(run1.body.data));
let run2 = await admin.call('POST', '/admin/scheduler/run');
while (run2.body.data.skipped) { await new Promise((r) => setTimeout(r, 500)); run2 = await admin.call('POST', '/admin/scheduler/run'); }
const g2 = run2.body.data.generated;
check('duplicate prevention: second run generates nothing', g2.medication + g2.appointment + g2.refill === 0, JSON.stringify(run2.body.data));

const rem = await newPat.call('GET', '/reminders?limit=50');
const types = new Set(rem.body.data.filter((r) => r.status === 'sent').map((r) => r.reminder_type));
check('medication reminder generated & sent', types.has('medication'), JSON.stringify(rem.body.data.map((r) => [r.reminder_type, r.scheduled_for, r.status])));
check('appointment reminder generated & sent', types.has('appointment'));
check('refill reminder generated & sent', types.has('refill'));
check('cancelled appointment has no active reminder', !rem.body.data.some((r) => r.reminder_type === 'appointment' && r.reference_id === appt2.body.data.id && ['pending', 'sent'].includes(r.status)));
check('later dose pending (not sent early)', rem.body.data.some((r) => r.reminder_type === 'medication' && r.status === 'pending'));

const notes = await admin.call('GET', `/notifications?patient_id=${newPid}&limit=100`);
const chans = notes.body.data.reduce((a, n) => { a[`${n.channel}:${n.status}`] = (a[`${n.channel}:${n.status}`] || 0) + 1; return a; }, {});
console.log('    notification attempts:', JSON.stringify(chans));
check('every attempt has a status', notes.body.data.every((n) => n.status));
check('simulated SMS clearly labelled', notes.body.data.filter((n) => n.channel === 'sms').every((n) => n.is_simulated && n.message.startsWith('[SIMULATED SMS')));
check('email recorded as skipped (no SMTP)', notes.body.data.some((n) => n.channel === 'email' && n.status === 'skipped'));

console.log('Patient response');
const medRem = rem.body.data.find((r) => r.reminder_type === 'medication' && r.status === 'sent');
const resp = await newPat.call('POST', `/reminders/${medRem.id}/respond`, { response: 'taken' });
check('patient confirms dose taken', resp.status === 200 && resp.body.data.display_status === 'taken');
const resp2 = await pat.call('POST', `/reminders/${medRem.id}/respond`, { response: 'taken' });
check('other patient cannot respond', resp2.status === 404);
const unread = await newPat.call('GET', '/notifications/unread-count');
check('unread count works', typeof unread.body.count === 'number');

console.log('Discontinue prescription stops reminders');
const disc = await doc.call('PATCH', `/prescriptions/${rx.body.data.id}/status`, { status: 'discontinued' });
check('discontinued', disc.status === 200);
const rem2 = await newPat.call('GET', '/reminders?type=medication&status=pending');
check('no pending medication reminders after discontinue', rem2.body.data.length === 0);
let run3 = await admin.call('POST', '/admin/scheduler/run');
while (run3.body.data.skipped) { await new Promise((r) => setTimeout(r, 500)); run3 = await admin.call('POST', '/admin/scheduler/run'); }
check('scheduler generates none for discontinued', run3.body.data.generated.medication === 0);

console.log('Pharmacist refill completion');
const pend = await pharm.call('GET', '/refills?view=upcoming');
const r1 = pend.body.data.find((r) => r.prescription_id === 1);
const comp = await pharm.call('PATCH', `/refills/${r1.id}/complete`, { quantity_dispensed: 60 });
const exhausted = comp.body.message === 'Refill marked as completed.'; // all allowed refills used (re-run without db:setup)
check(exhausted ? 'refill completed; no next refill because refills are exhausted' : 'refill completed + next scheduled', comp.status === 200 && (comp.body.nextRefill || exhausted), JSON.stringify(comp.body));
check('doctor cannot complete refill', (await doc.call('PATCH', `/refills/${r1.id}/complete`, {})).status === 403);

console.log('Dashboards');
for (const [n, c] of [['admin', admin], ['doctor', doc], ['pharmacist', pharm], ['patient', pat]]) {
  const t0 = Date.now(); const d = await c.call('GET', '/dashboard');
  check(`${n} dashboard (${Date.now() - t0} ms)`, d.status === 200 && d.body.role === n, JSON.stringify(d.body).slice(0, 300));
}

console.log('Admin');
check('activity logs', (await admin.call('GET', '/admin/activity-logs')).body.data.length > 0);
check('invalid setting rejected', (await admin.call('PUT', '/admin/settings', { refill_reminder_time: '25:99' })).status === 422);
check('setting saved', (await admin.call('PUT', '/admin/settings', { appointment_reminder_hours: '24,2' })).status === 200);
const deact = await admin.call('PATCH', `/users/${newPat.login.body.user.id}/status`, { is_active: false });
check('deactivate account', deact.status === 200);
check('deactivated user loses access immediately', (await newPat.call('GET', '/dashboard')).status === 401);
check('SQL injection attempt is harmless', (await admin.call('GET', `/patients?search=${encodeURIComponent("' OR 1=1 --")}`)).body.data.length === 0);

console.log('User management (search, sort, pagination, summary)');
const ul = await admin.call('GET', '/users?limit=2&page=1&sort=username&dir=asc');
check('users list paginates', ul.status === 200 && ul.body.data.length <= 2 && ul.body.pagination.total >= 4, JSON.stringify(ul.body).slice(0, 300));
check('users list sorted by username', ul.body.data.length < 2 || ul.body.data[0].username.localeCompare(ul.body.data[1].username) <= 0);
check('users summary has role counts', ul.body.summary && ul.body.summary.total >= 4 && ul.body.summary.roles.doctor.total >= 1, JSON.stringify(ul.body.summary));
const us = await admin.call('GET', '/users?search=mugisha');
check('users search', us.body.data.length >= 1 && us.body.data.every((u) => /mugisha/i.test(u.username + u.last_name + u.email)));
check('invalid sort rejected', (await admin.call('GET', '/users?sort=password_hash')).status === 422);

console.log('Self-registration, first sign-in and preferences');
const sfx = Date.now() % 1000000;
const self = await client('nobody', 'x');
const sreg = await self.call('POST', '/auth/register', {
  first_name: 'Self', last_name: 'Registered', username: `selfreg${sfx}`, email: `selfreg${sfx}@example.test`,
  password: 'Password123', confirm_password: 'Password123', language: 'sw', accept_privacy: true,
});
check('patient registers online (201) and is signed in', sreg.status === 201 && sreg.body.user.role === 'patient' && sreg.body.user.language === 'sw', JSON.stringify(sreg.body));
check('new self-registered patient is asked for onboarding', sreg.body.user?.onboarding_required === true);
check('registered patient reaches dashboard', (await self.call('GET', '/dashboard')).status === 200);
const dupe = await self.call('POST', '/auth/register', {
  first_name: 'A', last_name: 'B', username: `selfreg${sfx}`, email: `x${sfx}@example.test`, password: 'Password123', confirm_password: 'Password123', accept_privacy: true,
});
check('duplicate username rejected', dupe.status === 409 || dupe.status === 422, JSON.stringify(dupe.body));
const pref = await self.call('PUT', '/auth/preferences', { language: 'fr', theme: 'dark' });
check('preferences saved', pref.status === 200, JSON.stringify(pref.body));
const me = await self.call('GET', '/auth/me');
check('preferences persist on the account', me.body.user.language === 'fr' && me.body.user.theme === 'dark', JSON.stringify(me.body));
await self.call('POST', '/auth/onboarding/complete');
check('onboarding completes once', (await self.call('GET', '/auth/me')).body.user.onboarding_required === false);
const msgFr = await fetch(`${BASE}/auth/login`, {
  method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Lang': 'fr' }, body: JSON.stringify({ identifier: 'admin', password: 'wrong' }),
}).then((r) => r.json());
check('API messages follow X-Lang', msgFr.message && !/invalid/i.test(msgFr.message), msgFr.message);

console.log('Public site, QR code and email status');
const cfg = await fetch(`${BASE}/public/config`).then((r) => r.json());
check('public config available', cfg.success && 'selfRegistration' in cfg.data, JSON.stringify(cfg));
check('QR never points to localhost', !/localhost|127\.0\.0\.1/.test(cfg.data.siteUrl || ''), cfg.data.siteUrl);
check('patient cannot read email status', (await pat.call('GET', '/admin/email/status')).status === 403);
const es = await admin.call('GET', '/admin/email/status');
check('admin email status hides secrets', es.status === 200 && !/xsmtpsib|xkeysib/.test(JSON.stringify(es.body)), JSON.stringify(es.body).slice(0, 200));
check('localhost site URL rejected', (await admin.call('PUT', '/admin/settings', { public_site_url: 'http://localhost:5000' })).status === 422);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
