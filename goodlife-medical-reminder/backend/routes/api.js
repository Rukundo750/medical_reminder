/**
 * REST API routes. Every route below the auth section requires a logged-in
 * user; requireRole() enforces the SRS role permissions per endpoint.
 */
const express = require('express');
const rateLimit = require('express-rate-limit');
const { requireAuth, requirePasswordChanged, requireRole } = require('../middlewares/auth');
const validate = require('../middlewares/validate');
const v = require('../validators');

const authController = require('../controllers/authController');
const userController = require('../controllers/userController');
const patientController = require('../controllers/patientController');
const medicationController = require('../controllers/medicationController');
const prescriptionController = require('../controllers/prescriptionController');
const appointmentController = require('../controllers/appointmentController');
const refillController = require('../controllers/refillController');
const reminderController = require('../controllers/reminderController');
const notificationController = require('../controllers/notificationController');
const dashboardController = require('../controllers/dashboardController');
const adminController = require('../controllers/adminController');
const publicController = require('../controllers/publicController');

const router = express.Router();

const ADMIN = 'admin';
const DOCTOR = 'doctor';
const PHARMACIST = 'pharmacist';
const PATIENT = 'patient';
const STAFF = [ADMIN, DOCTOR, PHARMACIST];

// ---- Authentication (FR-01) ----------------------------------------------
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  message: { success: false, message: 'Too many failed login attempts. Please wait 15 minutes and try again.' },
});

router.post('/auth/login', loginLimiter, v.auth.login, validate, authController.login);
router.post('/auth/logout', authController.logout);
router.get('/auth/me', requireAuth, authController.me);
router.get('/auth/session', authController.session);
router.post('/auth/change-password', requireAuth, v.auth.changePassword, validate, authController.changePassword);

// Public patient self-registration (can be switched off in System settings).
const registerLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { success: false, message: 'Too many registration attempts. Please try again later.' },
});
router.post('/auth/register', registerLimiter, v.auth.register, validate, authController.register);

// Language / appearance preference: allowed even before a temporary password is replaced.
router.put('/auth/preferences', requireAuth, v.auth.preferences, validate, authController.preferences);

// ---- Public homepage data (no sign-in) -----------------------------------
router.get('/public/config', publicController.config);
router.get('/public/qr.:format', (req, res, next) => (['png', 'svg'].includes(req.params.format) ? next() : next('route')), publicController.qr);

// Everything below: logged in, and temporary password already replaced.
router.use(requireAuth, requirePasswordChanged);

router.post('/auth/onboarding/complete', authController.completeOnboarding);

// ---- Dashboard (FR-09 to FR-12) -------------------------------------------
router.get('/dashboard', dashboardController.get);

// ---- Users (FR-02, admin only) -------------------------------------------
router.get('/users', requireRole(ADMIN), v.users.list, validate, userController.list);
router.post('/users', requireRole(ADMIN), v.users.createStaff, validate, userController.createStaff);
router.get('/users/:id', requireRole(ADMIN), v.users.byId, validate, userController.getById);
router.put('/users/:id', requireRole(ADMIN), v.users.update, validate, userController.update);
router.patch('/users/:id/status', requireRole(ADMIN), v.users.setStatus, validate, userController.setStatus);
router.post('/users/:id/reset-password', requireRole(ADMIN), v.users.byId, validate, userController.resetPassword);
router.get('/doctors', requireRole(ADMIN, DOCTOR), userController.listDoctors);

// ---- Patients (FR-03) -----------------------------------------------------
router.get('/patients/me', requireRole(PATIENT), patientController.me);
router.put('/patients/me', requireRole(PATIENT), v.patients.updateOwnContact, validate, patientController.updateMe);
router.get('/patients', requireRole(...STAFF), v.patients.list, validate, patientController.list);
router.post('/patients', requireRole(ADMIN), v.patients.create, validate, patientController.create);
router.get('/patients/:id', requireRole(...STAFF), v.patients.byId, validate, patientController.getById);
router.put('/patients/:id', requireRole(ADMIN), v.patients.update, validate, patientController.update);

// ---- Medications catalogue ------------------------------------------------
router.get('/medications', requireRole(...STAFF), v.medications.list, validate, medicationController.list);
router.post('/medications', requireRole(...STAFF), v.medications.create, validate, medicationController.create);
router.put('/medications/:id', requireRole(DOCTOR, PHARMACIST, ADMIN), v.medications.update, validate, medicationController.update);

// ---- Prescriptions & schedules (FR-04) ------------------------------------
router.get('/prescriptions/today', requireRole(DOCTOR, PATIENT), prescriptionController.today);
router.get('/prescriptions', v.prescriptions.list, validate, prescriptionController.list);
router.post('/prescriptions', requireRole(DOCTOR), v.prescriptions.create, validate, prescriptionController.create);
router.get('/prescriptions/:id', v.prescriptions.byId, validate, prescriptionController.getById);
router.put('/prescriptions/:id', requireRole(DOCTOR), v.prescriptions.update, validate, prescriptionController.update);
router.patch('/prescriptions/:id/status', requireRole(DOCTOR), v.prescriptions.setStatus, validate, prescriptionController.setStatus);

// ---- Appointments (FR-06) -------------------------------------------------
router.get('/appointments', requireRole(ADMIN, DOCTOR, PATIENT), v.appointments.list, validate, appointmentController.list);
router.post('/appointments', requireRole(ADMIN, DOCTOR), v.appointments.create, validate, appointmentController.create);
router.get('/appointments/:id', requireRole(ADMIN, DOCTOR, PATIENT), v.appointments.byId, validate, appointmentController.getById);
router.put('/appointments/:id', requireRole(ADMIN, DOCTOR), v.appointments.update, validate, appointmentController.update);
router.patch('/appointments/:id/cancel', requireRole(ADMIN, DOCTOR), v.appointments.cancel, validate, appointmentController.cancel);
router.patch('/appointments/:id/complete', requireRole(ADMIN, DOCTOR), v.appointments.byId, validate, appointmentController.complete);

// ---- Prescription refills (FR-07) -----------------------------------------
router.get('/refills', v.refills.list, validate, refillController.list);
router.post('/refills', requireRole(PHARMACIST, DOCTOR, ADMIN), v.refills.create, validate, refillController.create);
router.put('/refills/:id', requireRole(PHARMACIST), v.refills.update, validate, refillController.update);
router.patch('/refills/:id/complete', requireRole(PHARMACIST), v.refills.complete, validate, refillController.complete);
router.patch('/refills/:id/cancel', requireRole(PHARMACIST), v.refills.cancel, validate, refillController.cancel);

// ---- Reminders (FR-05) ----------------------------------------------------
router.get('/reminders', requireRole(ADMIN, DOCTOR, PATIENT), v.reminders.list, validate, reminderController.list);
router.post('/reminders/:id/respond', requireRole(PATIENT), v.reminders.respond, validate, reminderController.respond);

// ---- Notifications (FR-08) ------------------------------------------------
router.get('/notifications', requireRole(ADMIN, DOCTOR, PATIENT), v.notifications.list, validate, notificationController.list);
router.get('/notifications/unread-count', requireRole(PATIENT), notificationController.unreadCount);
router.patch('/notifications/read-all', requireRole(PATIENT), notificationController.markAllRead);
router.patch('/notifications/:id/read', requireRole(PATIENT), v.notifications.byId, validate, notificationController.markRead);

// ---- Administration (SRS 2.1, FR-13) --------------------------------------
router.get('/admin/activity-logs', requireRole(ADMIN), v.reports.activity, validate, adminController.activityLogs);
router.get('/admin/settings', requireRole(ADMIN), adminController.getSettings);
router.put('/admin/settings', requireRole(ADMIN), adminController.updateSettings);
router.post('/admin/scheduler/run', requireRole(ADMIN), adminController.runScheduler);
router.get('/admin/email/status', requireRole(ADMIN), adminController.emailStatus);
router.post('/admin/email/test', requireRole(ADMIN), v.admin.testEmail, validate, adminController.testEmail);

module.exports = router;
