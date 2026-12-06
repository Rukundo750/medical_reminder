/** Reminder engine rules that do not need a database. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { pickReminderTimes, displayStatus } = require('../../services/reminderService');
const templates = require('../../templates/messages');

const settings = { unconfirmedAfterMinutes: 60 };

test('future reminder times are all generated', () => {
  const times = ['2026-12-06 10:00:00', '2026-12-07 08:00:00'];
  assert.deepEqual(pickReminderTimes(times, '2026-12-05 12:00:00'), times);
});

test('of the times already passed, only the latest is generated (short-notice booking)', () => {
  // Appointment at 15:00, reminders at -24h and -2h, booked at 14:00.
  const times = ['2026-12-04 15:00:00', '2026-12-05 13:00:00'];
  assert.deepEqual(pickReminderTimes(times, '2026-12-05 13:50:00'), ['2026-12-05 13:00:00']);
});

test('pickReminderTimes is deterministic, so repeated runs pick the same events', () => {
  const times = ['2026-12-05 13:00:00', '2026-12-04 15:00:00', '2026-12-05 13:00:00'];
  const a = pickReminderTimes(times, '2026-12-05 13:50:00');
  const b = pickReminderTimes(times, '2026-12-05 13:51:00');
  assert.deepEqual(a, b);
  assert.equal(new Set(a).size, a.length, 'no duplicates');
});

test('unanswered dose reminder becomes "unconfirmed", never "missed"', () => {
  const r = { reminder_type: 'medication', status: 'sent', patient_response: null, scheduled_for: '2026-12-05 08:00:00' };
  assert.equal(displayStatus(r, '2026-12-05 08:30:00', settings), 'sent');
  assert.equal(displayStatus(r, '2026-12-05 09:30:00', settings), 'unconfirmed');
  assert.notEqual(displayStatus(r, '2026-12-06 09:30:00', settings), 'missed');
});

test('patient response takes precedence in display status', () => {
  const base = { reminder_type: 'medication', status: 'sent', scheduled_for: '2026-12-05 08:00:00' };
  assert.equal(displayStatus({ ...base, patient_response: 'taken' }, '2026-12-06 00:00:00', settings), 'taken');
  assert.equal(displayStatus({ ...base, patient_response: 'not_taken' }, '2026-12-06 00:00:00', settings), 'not_taken');
});

test('appointment reminders are never flagged unconfirmed', () => {
  const r = { reminder_type: 'appointment', status: 'sent', patient_response: null, scheduled_for: '2026-12-05 08:00:00' };
  assert.equal(displayStatus(r, '2026-12-06 09:30:00', settings), 'sent');
});

test('simulated SMS text is clearly labelled (business rule 12)', () => {
  assert.match(templates.smsText('t', 'Take your medication'), /^\[SIMULATED SMS - not actually sent\]/);
});

test('medication message repeats instructions and never suggests dosage changes', () => {
  const m = templates.medication({
    medicationName: 'Metformin', strength: '500 mg', dosage: '1 tablet', instructions: 'Take with meals', scheduledFor: '2026-12-05 08:00:00',
  });
  assert.match(m.title, /Metformin 500 mg/);
  assert.match(m.message, /1 tablet/);
  assert.match(m.message, /08:00/);
  assert.match(m.message, /Take with meals/);
  assert.doesNotMatch(m.message, /increase|decrease|double/i);
});

test('email body escapes HTML', () => {
  const emails = require('../../templates/emails');
  const { html } = emails.reminder({ lang: 'en', firstName: '<b>Al</b>', title: 'Title', message: 'Msg <script>x</script>' });
  assert.doesNotMatch(html, /<script>|<b>Al/);
});

test('welcome email never stores the temporary password in its redacted copy', () => {
  const emails = require('../../templates/emails');
  const mail = emails.welcome({ lang: 'fr', role: 'patient', firstName: 'Ana', username: 'ana', tempPassword: 'Secret#123', siteUrl: 'https://example.org' });
  assert.match(mail.html, /Secret#123/);
  assert.doesNotMatch(mail.textRedacted, /Secret#123/);
});
