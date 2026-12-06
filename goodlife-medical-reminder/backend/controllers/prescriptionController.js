/**
 * Prescriptions and medication schedules (FR-04, SRS 6.2).
 * Only the doctor assigned to a patient can create or change prescribed
 * medication instructions (business rule 6); pharmacists and admins can view.
 */
const AppError = require('../utils/AppError');
const { transaction } = require('../config/db');
const prescriptionModel = require('../models/prescriptionModel');
const medicationModel = require('../models/medicationModel');
const access = require('../services/accessService');
const reminderService = require('../services/reminderService');
const activity = require('../services/activityLogger');
const { pagination, paged } = require('../utils/helpers');
const { todayLocal } = require('../utils/datetime');

const LOCKED = ['completed', 'discontinued'];

async function loadAccessible(user, id) {
  const pr = await prescriptionModel.findById(id);
  if (!pr) throw AppError.notFound('Prescription not found.');
  await access.assertCanViewPatient(user, pr.patient_id);
  return pr;
}

async function list(req, res) {
  const pg = pagination(req.filters);
  const scope = access.listScope(req.user);
  if (req.filters.patient_id && req.user.role !== 'patient') {
    await access.assertCanViewPatient(req.user, req.filters.patient_id);
    scope.patientId = req.filters.patient_id;
  }
  const { rows, total } = await prescriptionModel.list({
    ...scope, status: req.filters.status, search: req.filters.search, ...pg,
  });
  res.json({ success: true, ...paged(rows, total, pg) });
}

async function getById(req, res) {
  res.json({ success: true, data: await loadAccessible(req.user, req.params.id) });
}

async function create(req, res) {
  const data = req.validated;
  const patient = await access.assertCanViewPatient(req.user, data.patient_id);
  access.assertDoctorForPatient(req.user, patient);
  const med = await medicationModel.findById(data.medication_id);
  if (!med) throw AppError.badRequest('The selected medication does not exist.');

  const id = await transaction(async (conn) => {
    const newId = await prescriptionModel.create({ ...data, doctor_id: req.user.doctorId }, conn);
    await prescriptionModel.replaceSchedules(newId, data.dose_times, conn);
    return newId;
  });
  await reminderService.refreshPrescription(id);

  await activity.log(req, 'prescription_created', {
    entityType: 'prescription', entityId: id,
    details: `${med.name} for patient ${patient.patient_number}, times ${data.dose_times.join(', ')}`,
  });
  res.status(201).json({ success: true, message: 'Prescription saved.', data: await prescriptionModel.findById(id) });
}

async function update(req, res) {
  const pr = await loadAccessible(req.user, req.params.id);
  access.assertDoctorForPatient(req.user, pr);
  if (LOCKED.includes(pr.status)) throw AppError.badRequest(`A ${pr.status} prescription cannot be edited.`);

  const data = { ...req.validated };
  // Allow clearing the end date.
  if (req.body.end_date === '' || req.body.end_date === null) data.end_date = null;
  const start = data.start_date || pr.start_date;
  const end = data.end_date === undefined ? pr.end_date : data.end_date;
  if (end && end < start) {
    throw new AppError(422, 'Please correct the highlighted fields.', { errors: [{ field: 'end_date', message: 'End date cannot be before the start date.' }] });
  }
  if (data.medication_id && !(await medicationModel.findById(data.medication_id))) {
    throw AppError.badRequest('The selected medication does not exist.');
  }

  await transaction(async (conn) => {
    await prescriptionModel.update(pr.id, data, conn);
    if (data.dose_times) await prescriptionModel.replaceSchedules(pr.id, data.dose_times, conn);
  });
  await reminderService.refreshPrescription(pr.id);

  await activity.log(req, 'prescription_updated', { entityType: 'prescription', entityId: pr.id, details: `Updated: ${Object.keys(data).join(', ')}` });
  res.json({ success: true, message: 'Prescription updated.', data: await prescriptionModel.findById(pr.id) });
}

async function setStatus(req, res) {
  const pr = await loadAccessible(req.user, req.params.id);
  access.assertDoctorForPatient(req.user, pr);
  const { status } = req.validated;
  if (LOCKED.includes(pr.status)) throw AppError.badRequest(`This prescription is already ${pr.status}.`);

  await transaction(async (conn) => {
    await prescriptionModel.setStatus(pr.id, status, conn);
    // Rule 9: completed/discontinued (or paused) prescriptions generate no new reminders.
    if (status !== 'active') await reminderService.cancelPrescription(pr.id, conn);
  });
  if (status === 'active') await reminderService.refreshPrescription(pr.id);

  await activity.log(req, 'prescription_status_changed', { entityType: 'prescription', entityId: pr.id, details: `${pr.status} -> ${status}` });
  res.json({ success: true, message: `Prescription marked as ${status.replace('_', ' ')}.`, data: await prescriptionModel.findById(pr.id) });
}

/** Today's dose schedule (patient: own; doctor: assigned patients). */
async function today(req, res) {
  const scope = access.listScope(req.user);
  const rows = await prescriptionModel.schedulesForDate(todayLocal(), scope);
  res.json({ success: true, data: rows });
}

module.exports = { list, getById, create, update, setStatus, today };
