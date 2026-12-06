/**
 * Prescription refills (FR-07, SRS 6.4). Refill dates always come from clinic
 * staff: either entered directly or calculated from the supply days they enter.
 */
const AppError = require('../utils/AppError');
const { transaction } = require('../config/db');
const refillModel = require('../models/refillModel');
const prescriptionModel = require('../models/prescriptionModel');
const access = require('../services/accessService');
const reminderService = require('../services/reminderService');
const activity = require('../services/activityLogger');
const { pagination, paged } = require('../utils/helpers');
const { todayLocal, addDays, nowLocal } = require('../utils/datetime');

function fieldError(field, message) {
  return new AppError(422, 'Please correct the highlighted fields.', { errors: [{ field, message }] });
}

async function loadAccessible(user, id) {
  const refill = await refillModel.findById(id);
  if (!refill) throw AppError.notFound('Refill record not found.');
  await access.assertCanViewPatient(user, refill.patient_id);
  return refill;
}

async function list(req, res) {
  const pg = pagination(req.filters);
  const { rows, total } = await refillModel.list({
    ...access.listScope(req.user),
    prescriptionId: req.filters.prescription_id,
    view: req.filters.view,
    today: todayLocal(),
    ...pg,
  });
  res.json({ success: true, ...paged(rows, total, pg) });
}

async function create(req, res) {
  const data = req.validated;
  const pr = await prescriptionModel.findById(data.prescription_id);
  if (!pr) throw AppError.notFound('Prescription not found.');
  const patient = await access.assertCanViewPatient(req.user, pr.patient_id);
  if (req.user.role === 'doctor') access.assertDoctorForPatient(req.user, patient);
  if (pr.status !== 'active') throw AppError.badRequest('Refills can only be recorded for active prescriptions.');

  const today = todayLocal();
  const expected = data.expected_refill_date || (data.supply_days ? addDays(today, data.supply_days) : null);
  if (!expected) throw fieldError('expected_refill_date', 'Enter an expected refill date or the number of supply days.');
  if (expected < today) throw fieldError('expected_refill_date', 'The expected refill date cannot be in the past.');

  const id = await refillModel.create({ ...data, expected_refill_date: expected, recorded_by: req.user.id });
  await reminderService.refreshRefill(id);
  await activity.log(req, 'refill_created', { entityType: 'refill', entityId: id, details: `Prescription #${pr.id} due ${expected}` });
  res.status(201).json({ success: true, message: 'Refill record saved.', data: await refillModel.findById(id) });
}

async function update(req, res) {
  const refill = await loadAccessible(req.user, req.params.id);
  if (refill.status !== 'pending') throw AppError.badRequest(`A ${refill.status} refill cannot be changed.`);
  const data = { ...req.validated, recorded_by: req.user.id };
  if (data.expected_refill_date && data.expected_refill_date < todayLocal()) {
    throw fieldError('expected_refill_date', 'The expected refill date cannot be in the past.');
  }
  await refillModel.update(refill.id, data);
  await reminderService.refreshRefill(refill.id);
  await activity.log(req, 'refill_updated', { entityType: 'refill', entityId: refill.id, details: `Updated: ${Object.keys(req.validated).join(', ')}` });
  res.json({ success: true, message: 'Refill record updated.', data: await refillModel.findById(refill.id) });
}

/**
 * Pharmacist records that a refill was dispensed. Optionally schedules the
 * next refill (from a date or the supply days) while refills remain.
 */
async function complete(req, res) {
  const refill = await loadAccessible(req.user, req.params.id);
  if (refill.status !== 'pending') throw AppError.badRequest(`This refill is already ${refill.status}.`);
  const data = req.validated;
  const today = todayLocal();
  if (data.next_refill_date && data.next_refill_date <= today) {
    throw fieldError('next_refill_date', 'The next refill date must be after today.');
  }

  const nextId = await transaction(async (conn) => {
    await refillModel.setStatus(refill.id, 'completed', {
      completedAt: nowLocal(), recordedBy: req.user.id, quantityDispensed: data.quantity_dispensed, notes: data.notes,
    }, conn);
    const done = await refillModel.countCompletedForPrescription(refill.prescription_id, conn);
    const nextDate = data.next_refill_date || (refill.supply_days ? addDays(today, refill.supply_days) : null);
    if (nextDate && refill.prescription_status === 'active' && done < refill.refills_allowed) {
      return refillModel.create({
        prescription_id: refill.prescription_id, expected_refill_date: nextDate,
        supply_days: refill.supply_days, recorded_by: req.user.id,
      }, conn);
    }
    return null;
  });

  await reminderService.refreshRefill(refill.id);
  if (nextId) await reminderService.refreshRefill(nextId);
  await activity.log(req, 'refill_completed', {
    entityType: 'refill', entityId: refill.id,
    details: nextId ? `Next refill #${nextId} scheduled` : 'No further refill scheduled',
  });
  res.json({
    success: true,
    message: nextId ? 'Refill completed and the next refill was scheduled.' : 'Refill marked as completed.',
    data: await refillModel.findById(refill.id),
    nextRefill: nextId ? await refillModel.findById(nextId) : null,
  });
}

async function cancel(req, res) {
  const refill = await loadAccessible(req.user, req.params.id);
  if (refill.status !== 'pending') throw AppError.badRequest(`This refill is already ${refill.status}.`);
  await refillModel.setStatus(refill.id, 'cancelled', { recordedBy: req.user.id, notes: req.validated.notes });
  await reminderService.refreshRefill(refill.id);
  await activity.log(req, 'refill_cancelled', { entityType: 'refill', entityId: refill.id });
  res.json({ success: true, message: 'Refill cancelled.', data: await refillModel.findById(refill.id) });
}

module.exports = { list, create, update, complete, cancel };
