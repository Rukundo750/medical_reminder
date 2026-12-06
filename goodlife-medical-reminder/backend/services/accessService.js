/**
 * Record-level access rules (SRS 2.x and business rules 3-6).
 *  - admin:      all patients
 *  - doctor:     only patients assigned to them
 *  - pharmacist: prescription/refill data only (no patient profile management)
 *  - patient:    only their own records
 */
const AppError = require('../utils/AppError');
const patientModel = require('../models/patientModel');

/** Throw 403/404 unless the current user may view this patient. Returns the patient. */
async function assertCanViewPatient(user, patientId) {
  const patient = await patientModel.findById(patientId);
  if (!patient) throw AppError.notFound('Patient not found.');
  if (!canViewPatient(user, patient)) throw AppError.forbidden('You do not have access to this patient record.');
  return patient;
}

function canViewPatient(user, patient) {
  switch (user.role) {
    case 'admin': return true;
    case 'pharmacist': return true; // needed to dispense refills; read-only
    case 'doctor': return patient.assigned_doctor_id === user.doctorId;
    case 'patient': return patient.id === user.patientId;
    default: return false;
  }
}

/** Only the doctor assigned to the patient may prescribe or change prescriptions (rule 6). */
function assertDoctorForPatient(user, patient) {
  if (user.role !== 'doctor' || patient.assigned_doctor_id !== user.doctorId) {
    throw AppError.forbidden('Only the doctor assigned to this patient can do this.');
  }
}

/** Scope filters to apply to list queries for the current user. */
function listScope(user) {
  switch (user.role) {
    case 'doctor': return { assignedDoctorId: user.doctorId };
    case 'patient': return { patientId: user.patientId };
    default: return {};
  }
}

module.exports = { assertCanViewPatient, canViewPatient, assertDoctorForPatient, listScope };
