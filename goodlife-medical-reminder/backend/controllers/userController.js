/** Staff account management by administrators (FR-02). */
const bcrypt = require('bcryptjs');
const AppError = require('../utils/AppError');
const { transaction } = require('../config/db');
const userModel = require('../models/userModel');
const staffModel = require('../models/staffModel');
const activity = require('../services/activityLogger');
const { generateTempPassword, pagination, paged } = require('../utils/helpers');
const notificationService = require('../services/notificationService');
const { BCRYPT_ROUNDS, inBackground } = require('./authController');
const { nowLocal } = require('../utils/datetime');

async function list(req, res) {
  const pg = pagination(req.filters);
  const isActive = req.filters.status ? req.filters.status === 'active' : undefined;
  const { rows, total } = await userModel.list({
    role: req.filters.role, search: req.filters.search, isActive, sort: req.filters.sort, dir: req.filters.dir, ...pg,
  });
  // Counts per role for the summary strip (independent of the current filters).
  const byRole = await userModel.countByRole();
  const summary = { total: 0, active: 0, roles: {} };
  for (const r of byRole) {
    summary.total += Number(r.total);
    summary.active += Number(r.active);
    summary.roles[r.role] = { total: Number(r.total), active: Number(r.active) };
  }
  res.json({ success: true, ...paged(rows, total, pg), summary });
}

async function getById(req, res) {
  const user = await userModel.findById(req.params.id);
  if (!user) throw AppError.notFound('User not found.');
  if (user.role === 'doctor') Object.assign(user, { profile: await staffModel.findDoctorByUserId(user.id) });
  if (user.role === 'pharmacist') Object.assign(user, { profile: await staffModel.findPharmacistByUserId(user.id) });
  res.json({ success: true, data: user });
}

/**
 * Create an admin, doctor or pharmacist account with a temporary password.
 * The temporary password is returned once so the administrator can hand it
 * over (SRS 6.1 "configured academic prototype process"); it is never logged.
 */
async function createStaff(req, res) {
  const data = req.validated;
  const tempPassword = generateTempPassword();
  const passwordHash = await bcrypt.hash(tempPassword, BCRYPT_ROUNDS);

  const userId = await transaction(async (conn) => {
    const id = await userModel.create({ ...data, password_hash: passwordHash, must_change_password: true }, conn);
    if (data.role === 'doctor') await staffModel.createDoctor(id, data, conn);
    if (data.role === 'pharmacist') await staffModel.createPharmacist(id, data, conn);
    return id;
  });

  if (await userModel.claimWelcomeEmail(userId, nowLocal())) {
    const account = await userModel.findById(userId);
    inBackground('welcome email', () => notificationService.sendAccountEmail(account, 'welcome', { tempPassword }));
  }

  await activity.log(req, 'user_created', { entityType: 'user', entityId: userId, details: `Created ${data.role} account "${data.username}"` });
  res.status(201).json({
    success: true,
    message: 'Account created. Share the temporary password with the user; they must change it at first login.',
    data: await userModel.findById(userId),
    temporaryPassword: tempPassword,
  });
}

async function update(req, res) {
  const { id } = req.params;
  const existing = await userModel.findById(id);
  if (!existing) throw AppError.notFound('User not found.');
  const data = req.validated;

  await transaction(async (conn) => {
    await userModel.update(id, data, conn);
    if (existing.role === 'doctor') await staffModel.updateDoctor(id, data, conn);
    if (existing.role === 'pharmacist') await staffModel.updatePharmacist(id, data, conn);
  });

  await activity.log(req, 'user_updated', { entityType: 'user', entityId: id, details: `Updated fields: ${Object.keys(data).join(', ')}` });
  res.json({ success: true, message: 'User updated.', data: await userModel.findById(id) });
}

async function setStatus(req, res) {
  const { id } = req.params;
  const { is_active: isActive } = req.validated;
  if (id === req.user.id && !isActive) throw AppError.badRequest('You cannot deactivate your own account.');
  const existing = await userModel.findById(id);
  if (!existing) throw AppError.notFound('User not found.');
  await userModel.setActive(id, isActive);
  await activity.log(req, isActive ? 'user_activated' : 'user_deactivated', { entityType: 'user', entityId: id, details: existing.username });
  res.json({ success: true, message: isActive ? 'Account activated.' : 'Account deactivated.' });
}

/** Authorised password reset (FR-01): admin issues a new temporary password. */
async function resetPassword(req, res) {
  const { id } = req.params;
  const existing = await userModel.findById(id);
  if (!existing) throw AppError.notFound('User not found.');
  const tempPassword = generateTempPassword();
  await userModel.setPassword(id, await bcrypt.hash(tempPassword, BCRYPT_ROUNDS), true);
  await activity.log(req, 'password_reset', { entityType: 'user', entityId: id, details: `Password reset for ${existing.username}` });
  res.json({
    success: true,
    message: 'Password reset. Give the user this temporary password; they must change it when they log in.',
    temporaryPassword: tempPassword,
  });
}

async function listDoctors(req, res) {
  res.json({ success: true, data: await staffModel.listDoctors() });
}

module.exports = { list, getById, createStaff, update, setStatus, resetPassword, listDoctors };
