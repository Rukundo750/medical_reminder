/**
 * Session authentication and role-based access control (FR-01, SRS 4.1).
 */
const AppError = require('../utils/AppError');
const userModel = require('../models/userModel');
const staffModel = require('../models/staffModel');
const patientModel = require('../models/patientModel');

/** Load the user + role profile ids for a session user. */
async function loadUser(userId) {
  const user = await userModel.findById(userId);
  if (!user) return null;
  if (user.role === 'doctor') user.doctorId = (await staffModel.findDoctorByUserId(user.id))?.id ?? null;
  if (user.role === 'pharmacist') user.pharmacistId = (await staffModel.findPharmacistByUserId(user.id))?.id ?? null;
  if (user.role === 'patient') user.patientId = (await patientModel.findByUserId(user.id))?.id ?? null;
  return user;
}

/**
 * Require a logged-in, active user. The user is re-read on every request so
 * that a deactivated account loses access immediately.
 */
async function requireAuth(req, res, next) {
  const userId = req.session?.userId;
  if (!userId) return next(AppError.unauthorized());
  const user = await loadUser(userId);
  if (!user || !user.is_active) {
    req.session.destroy(() => {});
    return next(AppError.unauthorized('Your session has ended. Please log in again.'));
  }
  req.user = user;
  return next();
}

/** Block everything except password change until a temporary password is replaced. */
function requirePasswordChanged(req, res, next) {
  if (req.user?.must_change_password) {
    return next(new AppError(403, 'You must change your temporary password before continuing.', { code: 'PASSWORD_CHANGE_REQUIRED' }));
  }
  return next();
}

/** Allow only the listed roles. */
function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return next(AppError.unauthorized());
    if (!roles.includes(req.user.role)) return next(AppError.forbidden());
    return next();
  };
}

module.exports = { requireAuth, requirePasswordChanged, requireRole, loadUser };
