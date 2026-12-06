/**
 * Notification delivery over three channels (FR-08):
 *   in_app - stored in the notifications table and shown in the patient portal
 *   sms    - SIMULATED: recorded and printed to the server console, never sent
 *   email  - sent through Brevo (see emailService) when configured, otherwise
 *            recorded as "skipped" with the reason
 * Every attempt gets a row with a status (business rule 11).
 */
const notificationModel = require('../models/notificationModel');
const emailService = require('./emailService');
const settingsService = require('./settingsService');
const templates = require('../templates/messages');
const emails = require('../templates/emails');
const { nowLocal } = require('../utils/datetime');

function isEmailConfigured() {
  return emailService.isConfigured();
}

async function sendInApp(base) {
  await notificationModel.create({ ...base, channel: 'in_app', status: 'sent', sent_at: nowLocal() });
  return 'sent';
}

async function sendSms(base, contact) {
  if (!contact.phone) {
    await notificationModel.create({
      ...base, channel: 'sms', status: 'skipped', error_message: 'Patient has no phone number on file.',
    });
    return 'skipped';
  }
  const text = templates.smsText(base.subject, base.message, contact.language);
  // Simulation: print instead of calling an SMS provider (SRS 1.5).
  console.log(`[SMS SIMULATION] to ${contact.phone}: ${text}`);
  await notificationModel.create({
    ...base, channel: 'sms', recipient: contact.phone, message: text, is_simulated: true,
    status: 'sent', sent_at: nowLocal(),
  });
  return 'sent';
}

/**
 * Send an email and record the attempt.
 * `storedMessage` is what goes into the notifications table (must not contain secrets).
 */
async function emailAndRecord(base, { to, toName, subject, html, text, storedMessage, tag }) {
  const result = await emailService.send({ to, toName, subject, html, text, tag });
  await notificationModel.create({
    ...base,
    channel: 'email',
    recipient: to || null,
    subject,
    message: storedMessage,
    status: result.status,
    error_message: result.error || null,
    provider_message_id: result.messageId || null,
    sent_at: result.status === 'sent' ? nowLocal() : null,
  });
  return result.status;
}

async function sendEmail(base, contact) {
  if (!contact.email) {
    await notificationModel.create({ ...base, channel: 'email', status: 'skipped', error_message: 'Patient has no email address on file.' });
    return 'skipped';
  }
  const body = emails.reminder({
    lang: contact.language, firstName: contact.first_name, title: base.subject, message: base.message,
    siteUrl: await settingsService.siteUrl(),
  });
  return emailAndRecord(base, {
    to: contact.email, toName: `${contact.first_name} ${contact.last_name}`, subject: body.subject,
    html: body.html, text: body.text, storedMessage: base.message, tag: `reminder-${base.notification_type}`,
  });
}

/**
 * Deliver one message to a patient on every enabled channel.
 * @returns {Promise<Record<string,string>>} status per channel
 */
async function deliver({ patientId, reminderId, type, title, message, scheduledFor, contact, settings }) {
  const base = {
    reminder_id: reminderId, patient_id: patientId, user_id: contact.user_id, notification_type: type,
    subject: title, message, scheduled_for: scheduledFor,
  };
  const results = { in_app: await sendInApp(base) };
  if (settings.smsEnabled && contact.notify_sms) results.sms = await sendSms(base, contact);
  if (settings.emailEnabled && contact.notify_email) results.email = await sendEmail(base, contact);
  return results;
}

/** One-off system message (e.g. welcome) shown in-app only. */
async function sendSystemMessage(patientId, { title, message }, conn, userId = null) {
  await notificationModel.create({
    patient_id: patientId, user_id: userId, channel: 'in_app', notification_type: 'system', subject: title, message,
    status: 'sent', sent_at: nowLocal(),
  }, conn);
}

/**
 * Account emails (welcome, first sign-in). Sent to any role; recorded with
 * notification_type "account". Temporary passwords are redacted in the record.
 * @param {object} user  users row (id, email, first_name, last_name, language, role) + optional patientId
 * @param {'welcome'|'firstLogin'} kind
 */
async function sendAccountEmail(user, kind, extra = {}) {
  const siteUrl = await settingsService.siteUrl();
  const common = { lang: user.language, firstName: user.first_name, siteUrl };
  const body = kind === 'welcome'
    ? emails.welcome({ ...common, role: user.role, username: user.username, ...extra })
    : emails.firstLogin({ ...common, when: extra.when || nowLocal() });
  const base = {
    patient_id: user.patientId || null, user_id: user.id, notification_type: 'account', scheduled_for: null,
  };
  return emailAndRecord(base, {
    to: user.email, toName: `${user.first_name} ${user.last_name}`, subject: body.subject,
    html: body.html, text: body.text, storedMessage: body.textRedacted, tag: `account-${kind}`,
  });
}

/** Administrator's delivery test; the attempt is recorded like any other email. */
async function sendTestEmail(user, to) {
  const body = emails.test({ lang: user.language, firstName: user.first_name, siteUrl: await settingsService.siteUrl() });
  const result = await emailService.send({ to, subject: body.subject, html: body.html, text: body.text, tag: 'test' });
  await notificationModel.create({
    patient_id: null, user_id: user.id, channel: 'email', notification_type: 'system', recipient: to,
    subject: body.subject, message: body.text, status: result.status, error_message: result.error || null,
    provider_message_id: result.messageId || null, sent_at: result.status === 'sent' ? nowLocal() : null,
  });
  return result;
}

module.exports = {
  deliver, sendSystemMessage, sendAccountEmail, sendTestEmail, isEmailConfigured,
};
