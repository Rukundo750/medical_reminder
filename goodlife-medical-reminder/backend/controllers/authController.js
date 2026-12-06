const bcrypt = require('bcryptjs');
const AppError = require('../utils/AppError');
const { transaction } = require('../config/db');
const userModel = require('../models/userModel');
const patientModel = require('../models/patientModel');
const { loadUser } = require('../middlewares/auth');
const activity = require('../services/activityLogger');
const settingsService = require('../services/settingsService');
const notificationService = require('../services/notificationService');
const reminderService = require('../services/reminderService');
const templates = require('../templates/messages');
const i18n = require('../i18n');
const { nowLocal } = require('../utils/datetime');

const BCRYPT_ROUNDS = 10;
// Compared against when the user does not exist, so response time does not reveal valid usernames.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', BCRYPT_ROUNDS);

function publicUser(u) {
  return {
    id: u.id, username: u.username, email: u.email, role: u.role,
    first_name: u.first_name, last_name: u.last_name, phone: u.phone,
    must_change_password: Boolean(u.must_change_password),
    language: u.language || 'en',
    theme: u.theme || 'system',
    onboarding_required: !u.onboarding_completed_at,
    first_login_at: u.first_login_at || null,
    doctorId: u.doctorId, pharmacistId: u.pharmacistId, patientId: u.patientId,
  };
}

/** Run an email task without delaying the HTTP response; failures are recorded, never thrown. */
function inBackground(label, task) {
  setImmediate(() => {
    task().catch((err) => console.error(`[email] ${label} failed:`, err.message));
  });
}

async function startSession(req, record) {
  // New session id on login prevents session fixation.
  await new Promise((resolve, reject) => req.session.regenerate((err) => (err ? reject(err) : resolve())));
  req.session.userId = record.id;
  req.session.role = record.role;
}

async function login(req, res) {
  const { identifier, password } = req.validated;
  const record = await userModel.findByLogin(identifier);
  const ok = await bcrypt.compare(password, record ? record.password_hash : DUMMY_HASH);

  if (!record || !ok) {
    await activity.log(req, 'login_failed', { entityType: 'user', entityId: record?.id, details: `Login attempt for "${identifier.slice(0, 60)}"` });
    throw AppError.unauthorized('Invalid username/email or password.');
  }
  if (!record.is_active) {
    await activity.log(req, 'login_blocked', { entityType: 'user', entityId: record.id, details: 'Inactive account' });
    throw AppError.forbidden('Your account is deactivated. Please contact the clinic administrator.');
  }

  await startSession(req, record);
  await userModel.touchLogin(record.id);

  // First sign-in ever: adopt the language the user picked on the sign-in page and send
  // the one-time "first sign-in" email. markFirstLogin() succeeds only once.
  const now = nowLocal();
  const firstLogin = await userModel.markFirstLogin(record.id, now);
  if (firstLogin) {
    const chosen = req.validated.language;
    if (chosen && chosen !== record.language) await userModel.setPreferences(record.id, { language: chosen });
  }

  const user = await loadUser(record.id);
  req.user = user;
  await activity.log(req, firstLogin ? 'first_login' : 'login', { entityType: 'user', entityId: user.id });
  if (firstLogin) {
    inBackground('first-login email', () => notificationService.sendAccountEmail(user, 'firstLogin', { when: now }));
  }
  res.json({ success: true, firstLogin, user: publicUser(user) });
}

async function logout(req, res) {
  if (req.session?.userId) {
    req.user = { id: req.session.userId };
    await activity.log(req, 'logout', { entityType: 'user', entityId: req.session.userId });
  }
  req.session.destroy(() => {
    res.clearCookie('glmr.sid');
    res.json({ success: true, message: 'You have been logged out.' });
  });
}

async function me(req, res) {
  res.json({ success: true, user: publicUser(req.user) });
}

/** Like /me but never 401: lets public pages check for an existing session quietly. */
async function session(req, res) {
  const user = req.session?.userId ? await loadUser(req.session.userId) : null;
  res.json({ success: true, user: user && user.is_active ? publicUser(user) : null });
}

async function changePassword(req, res) {
  const { current_password: current, new_password: next } = req.validated;
  const record = await userModel.findByIdWithHash(req.user.id);
  if (!(await bcrypt.compare(current, record.password_hash))) {
    throw new AppError(422, 'Please correct the highlighted fields.', {
      errors: [{ field: 'current_password', message: 'Current password is incorrect.' }],
    });
  }
  if (current === next) {
    throw new AppError(422, 'Please correct the highlighted fields.', {
      errors: [{ field: 'new_password', message: 'Choose a password different from the current one.' }],
    });
  }
  await userModel.setPassword(req.user.id, await bcrypt.hash(next, BCRYPT_ROUNDS), false);
  await activity.log(req, 'password_changed', { entityType: 'user', entityId: req.user.id });
  res.json({ success: true, message: 'Your password has been changed.' });
}

/**
 * Public patient self-registration (homepage "Create account").
 * The patient chooses their own password, is signed in immediately and gets
 * exactly one welcome email. Staff accounts can only be created by an admin.
 */
async function register(req, res) {
  const settings = await settingsService.get();
  if (!settings.selfRegistration) {
    throw AppError.forbidden('Online registration is currently closed. Please contact the clinic to open an account.');
  }
  const data = req.validated;
  const language = i18n.normalize(data.language || req.get('x-lang'));
  const passwordHash = await bcrypt.hash(data.password, BCRYPT_ROUNDS);
  const now = nowLocal();

  const { userId, patient } = await transaction(async (conn) => {
    const id = await userModel.create({
      username: data.username, email: data.email, first_name: data.first_name, last_name: data.last_name,
      phone: data.phone, role: 'patient', password_hash: passwordHash, must_change_password: false,
      language, self_registered: true,
    }, conn);
    const created = await patientModel.create(id, { date_of_birth: data.date_of_birth, gender: data.gender }, conn);
    await notificationService.sendSystemMessage(
      created.id, templates.welcome({ firstName: data.first_name, lang: language }), conn, id,
    );
    return { userId: id, patient: created };
  });

  // This request is the account's first sign-in: no separate "first sign-in" email.
  await userModel.markFirstLogin(userId, now);
  await userModel.touchLogin(userId);
  await startSession(req, { id: userId, role: 'patient' });
  const user = await loadUser(userId);
  req.user = user;
  await activity.log(req, 'patient_self_registered', {
    entityType: 'patient', entityId: patient.id, details: `Self-registered patient ${patient.patient_number}`,
  });

  if (await userModel.claimWelcomeEmail(userId, now)) {
    inBackground('welcome email', () => notificationService.sendAccountEmail(user, 'welcome', { selfRegistered: true }));
  }
  res.status(201).json({ success: true, message: 'Your account has been created.', user: publicUser(user) });
}

/** Save language / theme. Allowed before a temporary password is changed. */
async function preferences(req, res) {
  const { language, theme } = req.validated;
  const changedLanguage = language && language !== req.user.language;
  await userModel.setPreferences(req.user.id, { language, theme });
  if (changedLanguage && req.user.patientId) await reminderService.regenerateForPatient(req.user.patientId);
  const user = await loadUser(req.user.id);
  req.user = user; // so the response message is translated into the new language
  res.json({ success: true, message: 'Preferences saved.', user: publicUser(user) });
}

async function completeOnboarding(req, res) {
  await userModel.completeOnboarding(req.user.id, nowLocal());
  await activity.log(req, 'onboarding_completed', { entityType: 'user', entityId: req.user.id });
  res.json({ success: true, message: 'Onboarding completed.', user: publicUser(await loadUser(req.user.id)) });
}

module.exports = {
  login, logout, me, session, changePassword, register, preferences, completeOnboarding,
  publicUser, inBackground, BCRYPT_ROUNDS,
};
