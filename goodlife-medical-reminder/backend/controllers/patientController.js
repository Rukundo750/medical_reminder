/** Patient registration and management (FR-03, SRS 6.1). */
const bcrypt = require('bcryptjs');
const AppError = require('../utils/AppError');
const { transaction } = require('../config/db');
const userModel = require('../models/userModel');
const patientModel = require('../models/patientModel');
const staffModel = require('../models/staffModel');
const prescriptionModel = require('../models/prescriptionModel');
const appointmentModel = require('../models/appointmentModel');
const refillModel = require('../models/refillModel');
const access = require('../services/accessService');
const activity = require('../services/activityLogger');
const notificationService = require('../services/notificationService');
const templates = require('../templates/messages');
const { generateTempPassword, pagination, paged } = require('../utils/helpers');
const { todayLocal } = require('../utils/datetime');
const { BCRYPT_ROUNDS, inBackground } = require('./authController');
const { nowLocal } = require('../utils/datetime');

const USER_FIELDS = ['username', 'email', 'first_name', 'last_name', 'phone', 'language'];
const pick = (obj, keys) => Object.fromEntries(keys.filter((k) => obj[k] !== undefined).map((k) => [k, obj[k]]));

async function assertDoctorExists(doctorId) {
  if (!doctorId) return;
  const doctor = await staffModel.findDoctorById(doctorId);
  if (!doctor || !doctor.is_active) throw AppError.badRequest('The selected doctor does not exist or is inactive.');
}

async function list(req, res) {
  const pg = pagination(req.filters);
  const doctorId = req.user.role === 'doctor' ? req.user.doctorId : undefined;
  const { rows, total } = await patientModel.list({ search: req.filters.search, doctorId, ...pg });
  res.json({ success: true, ...paged(rows, total, pg) });
}

async function create(req, res) {
  const data = req.validated;
  await assertDoctorExists(data.assigned_doctor_id);
  const tempPassword = generateTempPassword();
  const passwordHash = await bcrypt.hash(tempPassword, BCRYPT_ROUNDS);

  const patient = await transaction(async (conn) => {
    const userId = await userModel.create({
      ...pick(data, USER_FIELDS), role: 'patient', password_hash: passwordHash, must_change_password: true,
    }, conn);
    const created = await patientModel.create(userId, data, conn);
    await notificationService.sendSystemMessage(
      created.id, templates.welcome({ firstName: data.first_name, lang: data.language }), conn, userId,
    );
    return { ...created, userId };
  });

  // One welcome email with the sign-in details (the stored copy has the password redacted).
  if (await userModel.claimWelcomeEmail(patient.userId, nowLocal())) {
    const account = { ...(await userModel.findById(patient.userId)), patientId: patient.id };
    inBackground('welcome email', () => notificationService.sendAccountEmail(account, 'welcome', { tempPassword }));
  }

  await activity.log(req, 'patient_registered', { entityType: 'patient', entityId: patient.id, details: `Registered patient ${patient.patient_number}` });
  res.status(201).json({
    success: true,
    message: 'Patient registered. Give the patient their username and temporary password; they must change it at first login.',
    data: await patientModel.findById(patient.id),
    temporaryPassword: tempPassword,
  });
}

async function getById(req, res) {
  const patient = await access.assertCanViewPatient(req.user, req.params.id);
  const all = { limit: 50, offset: 0, patientId: patient.id };
  const [prescriptions, appointments, refills] = await Promise.all([
    prescriptionModel.list(all),
    appointmentModel.list({ ...all, order: 'DESC' }),
    refillModel.list({ ...all, today: todayLocal() }),
  ]);
  res.json({
    success: true,
    data: { ...patient, prescriptions: prescriptions.rows, appointments: appointments.rows, refills: refills.rows },
  });
}

async function update(req, res) {
  const { id } = req.params;
  const patient = await patientModel.findById(id);
  if (!patient) throw AppError.notFound('Patient not found.');
  const data = req.validated;
  if (data.assigned_doctor_id) await assertDoctorExists(data.assigned_doctor_id);

  await transaction(async (conn) => {
    await userModel.update(patient.user_id, pick(data, USER_FIELDS), conn);
    await patientModel.update(id, data, conn);
  });
  await activity.log(req, 'patient_updated', { entityType: 'patient', entityId: id, details: `Updated fields: ${Object.keys(data).join(', ')}` });
  res.json({ success: true, message: 'Patient updated.', data: await patientModel.findById(id) });
}

/** Patient: own profile summary. */
async function me(req, res) {
  const patient = await patientModel.findById(req.user.patientId);
  if (!patient) throw AppError.notFound('Patient profile not found.');
  res.json({ success: true, data: patient });
}

/** Patient: update permitted contact information only (SRS 2.4). */
async function updateMe(req, res) {
  const patient = await patientModel.findById(req.user.patientId);
  if (!patient) throw AppError.notFound('Patient profile not found.');
  const data = req.validated;
  const profileFields = ['address', 'emergency_contact_name', 'emergency_contact_phone', 'notify_sms', 'notify_email'];
  await transaction(async (conn) => {
    await userModel.update(patient.user_id, pick(data, ['email', 'phone']), conn);
    await patientModel.update(patient.id, pick(data, profileFields), conn);
  });
  await activity.log(req, 'contact_updated', { entityType: 'patient', entityId: patient.id, details: `Updated: ${Object.keys(data).join(', ')}` });
  res.json({ success: true, message: 'Your contact information has been updated.', data: await patientModel.findById(patient.id) });
}

module.exports = { list, create, getById, update, me, updateMe };
