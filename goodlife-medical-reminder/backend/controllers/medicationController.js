/** Medication reference catalogue and availability (SRS 2.3). */
const AppError = require('../utils/AppError');
const medicationModel = require('../models/medicationModel');
const activity = require('../services/activityLogger');

async function list(req, res) {
  const rows = await medicationModel.list({
    search: req.filters.search,
    availableOnly: Boolean(req.filters.available),
  });
  res.json({ success: true, data: rows });
}

async function getById(req, res) {
  const med = await medicationModel.findById(req.params.id);
  if (!med) throw AppError.notFound('Medication not found.');
  res.json({ success: true, data: med });
}

async function create(req, res) {
  const id = await medicationModel.create(req.validated);
  await activity.log(req, 'medication_created', { entityType: 'medication', entityId: id, details: req.validated.name });
  res.status(201).json({ success: true, message: 'Medication added.', data: await medicationModel.findById(id) });
}

/**
 * Pharmacists update availability/stock (and catalogue details); doctors may
 * correct catalogue details. Catalogue changes never alter a prescription's
 * dosage, which lives on the prescription itself.
 */
async function update(req, res) {
  const { id } = req.params;
  if (!(await medicationModel.findById(id))) throw AppError.notFound('Medication not found.');
  const allowed = req.user.role === 'doctor'
    ? ['name', 'generic_name', 'form', 'strength', 'description']
    : ['name', 'generic_name', 'form', 'strength', 'description', 'stock_quantity', 'is_available'];
  await medicationModel.update(id, req.validated, allowed);
  await activity.log(req, 'medication_updated', { entityType: 'medication', entityId: id, details: `Updated: ${Object.keys(req.validated).join(', ')}` });
  res.json({ success: true, message: 'Medication updated.', data: await medicationModel.findById(id) });
}

module.exports = { list, getById, create, update };
