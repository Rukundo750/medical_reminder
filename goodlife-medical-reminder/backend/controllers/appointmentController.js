/** Clinic appointments (FR-06, SRS 6.3). Doctors and administrators can schedule. */
const AppError = require('../utils/AppError');
const appointmentModel = require('../models/appointmentModel');
const staffModel = require('../models/staffModel');
const access = require('../services/accessService');
const reminderService = require('../services/reminderService');
const activity = require('../services/activityLogger');
const { pagination, paged } = require('../utils/helpers');
const { nowLocal } = require('../utils/datetime');

function scopeFor(user) {
  if (user.role === 'patient') return { patientId: user.patientId };
  if (user.role === 'doctor') return { doctorScopeId: user.doctorId };
  return {};
}

function canManage(user, appt) {
  if (user.role === 'admin') return true;
  return user.role === 'doctor' && (appt.doctor_id === user.doctorId || appt.assigned_doctor_id === user.doctorId);
}

async function loadAccessible(user, id) {
  const appt = await appointmentModel.findById(id);
  if (!appt) throw AppError.notFound('Appointment not found.');
  const allowed = user.role === 'admin'
    || (user.role === 'patient' && appt.patient_id === user.patientId)
    || canManage(user, appt);
  if (!allowed) throw AppError.forbidden('You do not have access to this appointment.');
  return appt;
}

function assertFuture(datetime) {
  if (datetime <= nowLocal()) {
    throw new AppError(422, 'Please correct the highlighted fields.', {
      errors: [{ field: 'appointment_datetime', message: 'The appointment must be in the future.' }],
    });
  }
}

async function list(req, res) {
  const pg = pagination(req.filters);
  const f = req.filters;
  const scope = scopeFor(req.user);
  if (f.patient_id && req.user.role !== 'patient') {
    await access.assertCanViewPatient(req.user, f.patient_id);
    scope.patientId = f.patient_id;
  }
  const now = nowLocal();
  const query = { ...scope, status: f.status, ...pg, now };
  if (f.from) query.from = `${f.from} 00:00:00`;
  if (f.to) query.to = `${f.to} 23:59:59`;
  if (f.view === 'upcoming') query.upcomingOnly = true;
  if (f.view === 'past') { query.to = now; query.order = 'DESC'; }
  if (!f.view || f.view === 'all') query.order = 'DESC';
  const { rows, total } = await appointmentModel.list(query);
  res.json({ success: true, ...paged(rows, total, pg) });
}

async function getById(req, res) {
  res.json({ success: true, data: await loadAccessible(req.user, req.params.id) });
}

async function create(req, res) {
  const data = req.validated;
  const patient = await access.assertCanViewPatient(req.user, data.patient_id);
  assertFuture(data.appointment_datetime);

  let doctorId;
  if (req.user.role === 'doctor') {
    access.assertDoctorForPatient(req.user, patient);
    doctorId = req.user.doctorId;
  } else {
    doctorId = data.doctor_id || patient.assigned_doctor_id;
    if (!doctorId) throw AppError.badRequest('Select the doctor for this appointment.');
    const doctor = await staffModel.findDoctorById(doctorId);
    if (!doctor || !doctor.is_active) throw AppError.badRequest('The selected doctor does not exist or is inactive.');
  }

  const id = await appointmentModel.create({ ...data, doctor_id: doctorId, created_by: req.user.id });
  await reminderService.refreshAppointment(id);
  await activity.log(req, 'appointment_created', {
    entityType: 'appointment', entityId: id, details: `Patient ${patient.patient_number} on ${data.appointment_datetime}`,
  });
  res.status(201).json({ success: true, message: 'Appointment scheduled.', data: await appointmentModel.findById(id) });
}

async function update(req, res) {
  const appt = await loadAccessible(req.user, req.params.id);
  if (!canManage(req.user, appt)) throw AppError.forbidden();
  if (appt.status !== 'scheduled') throw AppError.badRequest(`A ${appt.status} appointment cannot be changed.`);
  const data = { ...req.validated };
  if (data.appointment_datetime) assertFuture(data.appointment_datetime);
  if (data.doctor_id) {
    if (req.user.role !== 'admin') delete data.doctor_id; // doctors cannot reassign
    else {
      const doctor = await staffModel.findDoctorById(data.doctor_id);
      if (!doctor || !doctor.is_active) throw AppError.badRequest('The selected doctor does not exist or is inactive.');
    }
  }
  await appointmentModel.update(appt.id, data);
  await reminderService.refreshAppointment(appt.id);
  await activity.log(req, 'appointment_updated', { entityType: 'appointment', entityId: appt.id, details: `Updated: ${Object.keys(data).join(', ')}` });
  res.json({ success: true, message: 'Appointment updated.', data: await appointmentModel.findById(appt.id) });
}

async function changeStatus(req, res, status) {
  const appt = await loadAccessible(req.user, req.params.id);
  if (!canManage(req.user, appt)) throw AppError.forbidden();
  if (appt.status !== 'scheduled') throw AppError.badRequest(`This appointment is already ${appt.status}.`);
  await appointmentModel.setStatus(appt.id, status, req.validated?.cancellation_reason);
  // Rule 8: a cancelled (or finished) appointment keeps no active reminders.
  await reminderService.refreshAppointment(appt.id);
  await activity.log(req, `appointment_${status}`, { entityType: 'appointment', entityId: appt.id, details: req.validated?.cancellation_reason });
  res.json({ success: true, message: `Appointment ${status}.`, data: await appointmentModel.findById(appt.id) });
}

const cancel = (req, res) => changeStatus(req, res, 'cancelled');
const complete = (req, res) => changeStatus(req, res, 'completed');

module.exports = { list, getById, create, update, cancel, complete };
