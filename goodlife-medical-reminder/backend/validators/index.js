/**
 * Request validation rules for every endpoint (SRS 4.1 "Validate all user inputs").
 */
const { body, query } = require('express-validator');
const c = require('./common');
const { SUPPORTED: LANGUAGES } = require('../i18n');

const ROLES = ['admin', 'doctor', 'pharmacist', 'patient'];
const STAFF_ROLES = ['admin', 'doctor', 'pharmacist'];
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

const bool = (field) => body(field).optional().isBoolean().withMessage('Must be true or false.').toBoolean();
const intField = (field, label, { min = 0, max = 100000 } = {}) => body(field)
  .optional({ values: 'null' })
  .isInt({ min, max }).withMessage(`${label} must be a whole number between ${min} and ${max}.`)
  .toInt();

const language = (field = 'language') => body(field).optional({ values: 'falsy' })
  .isIn(LANGUAGES).withMessage('Choose a supported language.');

// ---- auth -----------------------------------------------------------------
const auth = {
  login: [
    body('identifier').isString().withMessage('Enter your username or email.').trim().notEmpty().withMessage('Enter your username or email.').isLength({ max: 150 }),
    body('password').isString().withMessage('Enter your password.').notEmpty().withMessage('Enter your password.').isLength({ max: 72 }),
    language(),
  ],
  changePassword: [
    body('current_password').isString().notEmpty().withMessage('Enter your current password.'),
    c.password('new_password'),
    body('confirm_password').custom((v, { req }) => v === req.body.new_password).withMessage('Passwords do not match.'),
  ],
  // Public patient self-registration from the homepage.
  register: [
    c.name('first_name', 'First name'), c.name('last_name', 'Last name'),
    c.username(), c.email(), c.phone(),
    c.dateField('date_of_birth', 'Date of birth', { optional: true }),
    body('gender').optional({ values: 'falsy' }).isIn(['male', 'female', 'other']).withMessage('Choose a valid gender.'),
    c.password('password'),
    body('confirm_password').custom((v, { req }) => v === req.body.password).withMessage('Passwords do not match.'),
    language(),
    body('accept_privacy').custom((v) => v === true || v === 'true' || v === 'on')
      .withMessage('You must accept the privacy notice to register.'),
  ],
  preferences: [
    language(),
    body('theme').optional({ values: 'falsy' }).isIn(['system', 'light', 'dark']).withMessage('Choose a valid appearance.'),
  ],
};

// ---- users (admin) --------------------------------------------------------
const users = {
  list: [
    ...c.paginationQuery,
    query('role').optional().isIn(ROLES),
    query('status').optional().isIn(['active', 'inactive']),
    query('sort').optional().isIn(['name', 'username', 'role', 'status', 'last_login', 'created']),
    query('dir').optional().isIn(['asc', 'desc']),
  ],
  createStaff: [
    body('role').isIn(STAFF_ROLES).withMessage('Role must be admin, doctor or pharmacist.'),
    c.username(), c.email(), c.name('first_name', 'First name'), c.name('last_name', 'Last name'), c.phone(),
    c.optionalText('specialization', 100, 'Specialization'),
    c.optionalText('license_number', 50, 'License number'),
    language(),
  ],
  update: [
    c.idParam(),
    c.username('username', { optional: true }), c.email('email', { optional: true }),
    c.name('first_name', 'First name', { optional: true }), c.name('last_name', 'Last name', { optional: true }),
    c.phone(),
    c.optionalText('specialization', 100, 'Specialization'),
    c.optionalText('license_number', 50, 'License number'),
    language(),
  ],
  setStatus: [c.idParam(), body('is_active').isBoolean().withMessage('is_active must be true or false.').toBoolean()],
  byId: [c.idParam()],
};

// ---- patients -------------------------------------------------------------
const patientProfileFields = [
  c.dateField('date_of_birth', 'Date of birth', { optional: true }),
  body('gender').optional({ values: 'falsy' }).isIn(['male', 'female', 'other']).withMessage('Choose a valid gender.'),
  c.optionalText('address', 255, 'Address'),
  body('emergency_contact_name').optional({ values: 'falsy' }).isString().trim().isLength({ max: 120 }),
  c.phone('emergency_contact_phone'),
  bool('notify_sms'), bool('notify_email'),
];

const patients = {
  list: [...c.paginationQuery],
  create: [
    c.username(), c.email(), c.name('first_name', 'First name'), c.name('last_name', 'Last name'), c.phone(),
    body('assigned_doctor_id').optional({ values: 'falsy' }).isInt({ min: 1 }).toInt(),
    language(),
    ...patientProfileFields,
  ],
  update: [
    c.idParam(),
    c.email('email', { optional: true }),
    c.name('first_name', 'First name', { optional: true }), c.name('last_name', 'Last name', { optional: true }),
    c.phone(),
    body('assigned_doctor_id').optional({ values: 'null' }).custom((v) => v === '' || Number.isInteger(+v)).customSanitizer((v) => (v === '' ? null : +v)),
    language(),
    ...patientProfileFields,
  ],
  updateOwnContact: [
    c.email('email', { optional: true }), c.phone(),
    c.optionalText('address', 255, 'Address'),
    body('emergency_contact_name').optional({ values: 'falsy' }).isString().trim().isLength({ max: 120 }),
    c.phone('emergency_contact_phone'),
    bool('notify_sms'), bool('notify_email'),
  ],
  byId: [c.idParam()],
};

// ---- medications ----------------------------------------------------------
const medications = {
  list: [query('search').optional().isString().trim().isLength({ max: 100 }), query('available').optional().isIn(['1', 'true'])],
  create: [
    body('name').isString().withMessage('Medication name is required.').trim().notEmpty().withMessage('Medication name is required.').isLength({ max: 120 }),
    c.optionalText('generic_name', 120, 'Generic name'),
    c.optionalText('form', 50, 'Form'),
    c.optionalText('strength', 50, 'Strength'),
    c.optionalText('description', 2000, 'Description'),
    intField('stock_quantity', 'Stock quantity', { max: 1000000 }),
    bool('is_available'),
  ],
  update: [
    c.idParam(),
    body('name').optional().isString().trim().notEmpty().isLength({ max: 120 }),
    c.optionalText('generic_name', 120, 'Generic name'),
    c.optionalText('form', 50, 'Form'),
    c.optionalText('strength', 50, 'Strength'),
    c.optionalText('description', 2000, 'Description'),
    intField('stock_quantity', 'Stock quantity', { max: 1000000 }),
    bool('is_available'),
  ],
};

// ---- prescriptions --------------------------------------------------------
const doseTimes = (optional) => {
  const chain = body('dose_times');
  return (optional ? chain.optional() : chain)
    .isArray({ min: 1, max: 12 }).withMessage('Enter between 1 and 12 prescribed times.')
    .custom((arr) => arr.every((t) => TIME_RE.test(t))).withMessage('Prescribed times must use HH:MM (24-hour) format.')
    .custom((arr) => new Set(arr).size === arr.length).withMessage('Prescribed times must not repeat.');
};

const endAfterStart = body('end_date').optional({ values: 'falsy' }).custom((end, { req }) => {
  if (req.body.start_date && end < req.body.start_date) throw new Error('End date cannot be before the start date.');
  return true;
});

const prescriptions = {
  list: [
    ...c.paginationQuery,
    query('status').optional().isIn(['active', 'on_hold', 'completed', 'discontinued']),
    query('patient_id').optional().isInt({ min: 1 }).toInt(),
  ],
  create: [
    body('patient_id').isInt({ min: 1 }).withMessage('Select a patient.').toInt(),
    body('medication_id').isInt({ min: 1 }).withMessage('Select a medication.').toInt(),
    body('dosage').isString().withMessage('Dosage instructions are required.').trim().notEmpty().withMessage('Dosage instructions are required.').isLength({ max: 100 }),
    body('frequency').isString().withMessage('Frequency is required.').trim().notEmpty().withMessage('Frequency is required.').isLength({ max: 100 }),
    c.dateField('start_date', 'Start date'),
    c.dateField('end_date', 'End date', { optional: true }), endAfterStart,
    c.optionalText('instructions', 2000, 'Instructions'),
    intField('quantity_prescribed', 'Quantity', { max: 100000 }),
    intField('refills_allowed', 'Refills allowed', { max: 50 }),
    doseTimes(false),
  ],
  update: [
    c.idParam(),
    body('medication_id').optional().isInt({ min: 1 }).toInt(),
    body('dosage').optional().isString().trim().notEmpty().isLength({ max: 100 }),
    body('frequency').optional().isString().trim().notEmpty().isLength({ max: 100 }),
    c.dateField('start_date', 'Start date', { optional: true }),
    c.dateField('end_date', 'End date', { optional: true }), endAfterStart,
    c.optionalText('instructions', 2000, 'Instructions'),
    intField('quantity_prescribed', 'Quantity', { max: 100000 }),
    intField('refills_allowed', 'Refills allowed', { max: 50 }),
    doseTimes(true),
  ],
  setStatus: [c.idParam(), body('status').isIn(['active', 'on_hold', 'completed', 'discontinued']).withMessage('Invalid status.')],
  byId: [c.idParam()],
};

// ---- appointments ---------------------------------------------------------
const appointments = {
  list: [
    ...c.paginationQuery, ...c.dateRangeQuery,
    query('status').optional().isIn(['scheduled', 'completed', 'cancelled']),
    query('view').optional().isIn(['upcoming', 'past', 'all']),
    query('patient_id').optional().isInt({ min: 1 }).toInt(),
  ],
  create: [
    body('patient_id').isInt({ min: 1 }).withMessage('Select a patient.').toInt(),
    body('doctor_id').optional({ values: 'falsy' }).isInt({ min: 1 }).toInt(),
    c.dateTimeField('appointment_datetime', 'Appointment date and time'),
    body('reason').isString().withMessage('Enter the reason for the appointment.').trim().notEmpty().withMessage('Enter the reason for the appointment.').isLength({ max: 255 }),
    c.optionalText('notes', 2000, 'Notes'),
  ],
  update: [
    c.idParam(),
    body('doctor_id').optional({ values: 'falsy' }).isInt({ min: 1 }).toInt(),
    c.dateTimeField('appointment_datetime', 'Appointment date and time', { optional: true }),
    body('reason').optional().isString().trim().notEmpty().isLength({ max: 255 }),
    c.optionalText('notes', 2000, 'Notes'),
  ],
  cancel: [c.idParam(), c.optionalText('cancellation_reason', 255, 'Cancellation reason')],
  byId: [c.idParam()],
};

// ---- refills --------------------------------------------------------------
const refills = {
  list: [
    ...c.paginationQuery,
    query('view').optional().isIn(['upcoming', 'overdue', 'pending', 'completed', 'cancelled']),
    query('prescription_id').optional().isInt({ min: 1 }).toInt(),
  ],
  create: [
    body('prescription_id').isInt({ min: 1 }).withMessage('Select a prescription.').toInt(),
    c.dateField('expected_refill_date', 'Expected refill date', { optional: true }),
    intField('supply_days', 'Supply days', { min: 1, max: 365 }),
    c.optionalText('notes', 1000, 'Notes'),
  ],
  update: [
    c.idParam(),
    c.dateField('expected_refill_date', 'Expected refill date', { optional: true }),
    intField('supply_days', 'Supply days', { min: 1, max: 365 }),
    c.optionalText('notes', 1000, 'Notes'),
  ],
  complete: [
    c.idParam(),
    intField('quantity_dispensed', 'Quantity dispensed', { min: 1, max: 100000 }),
    c.dateField('next_refill_date', 'Next refill date', { optional: true }),
    c.optionalText('notes', 1000, 'Notes'),
  ],
  cancel: [c.idParam(), c.optionalText('notes', 1000, 'Notes')],
};

// ---- reminders / notifications / reports -------------------------------------
const reminders = {
  list: [
    ...c.paginationQuery, ...c.dateRangeQuery,
    query('type').optional().isIn(['medication', 'appointment', 'refill']),
    query('status').optional().isIn(['pending', 'sent', 'failed', 'cancelled', 'expired']),
    query('response').optional().isIn(['acknowledged', 'taken', 'not_taken', 'none']),
    query('patient_id').optional().isInt({ min: 1 }).toInt(),
  ],
  respond: [c.idParam(), body('response').isIn(['acknowledged', 'taken', 'not_taken']).withMessage('Choose a valid response.')],
};

const notifications = {
  list: [
    ...c.paginationQuery, ...c.dateRangeQuery,
    query('unread').optional().isIn(['1', 'true']),
    query('channel').optional().isIn(['sms', 'email', 'in_app']),
    query('status').optional().isIn(['pending', 'sent', 'failed', 'skipped']),
    query('type').optional().isIn(['medication', 'appointment', 'refill', 'system']),
    query('patient_id').optional().isInt({ min: 1 }).toInt(),
  ],
  byId: [c.idParam()],
};

const reports = {
  activity: [...c.paginationQuery, ...c.dateRangeQuery, query('action').optional().isString().isLength({ max: 80 })],
};

const admin = {
  testEmail: [c.email('to', { optional: true })],
};

module.exports = {
  admin, auth, users, patients, medications, prescriptions, appointments, refills, reminders, notifications, reports,
};
