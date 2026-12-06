const { body, param, query } = require('express-validator');
const dt = require('../utils/datetime');

const idParam = (name = 'id') => param(name).isInt({ min: 1 }).withMessage('Invalid id.').toInt();

const password = (field = 'password') => body(field)
  .isString()
  .isLength({ min: 8, max: 72 }).withMessage('Password must be 8-72 characters.')
  .matches(/[a-z]/).withMessage('Password needs a lowercase letter.')
  .matches(/[A-Z]/).withMessage('Password needs an uppercase letter.')
  .matches(/\d/).withMessage('Password needs a number.');

const name = (field, label, { optional = false } = {}) => {
  const chain = body(field);
  return (optional ? chain.optional() : chain)
    .isString().withMessage(`${label} is required.`).trim()
    .notEmpty().withMessage(`${label} is required.`)
    .isLength({ max: 80 }).withMessage(`${label} is too long.`)
    .matches(/^[\p{L}][\p{L} .'-]*$/u).withMessage(`${label} contains invalid characters.`);
};

const email = (field = 'email', { optional = false } = {}) => {
  const chain = body(field);
  return (optional ? chain.optional() : chain)
    .isString().withMessage('Email is required.').trim()
    .isEmail().withMessage('Enter a valid email address.')
    .isLength({ max: 150 })
    .normalizeEmail({ gmail_remove_dots: false, gmail_remove_subaddress: false });
};

const phone = (field = 'phone') => body(field)
  .optional({ values: 'falsy' })
  .isString().trim()
  .matches(/^\+?[0-9 ()-]{7,20}$/).withMessage('Enter a valid phone number, e.g. +250 788 123 456.');

const username = (field = 'username', { optional = false } = {}) => {
  const chain = body(field);
  return (optional ? chain.optional() : chain)
    .isString().withMessage('Username is required.').trim()
    .matches(/^[a-zA-Z0-9._-]{3,50}$/).withMessage('Username must be 3-50 letters, numbers, dots, dashes or underscores.');
};

const optionalText = (field, max, label = 'This field') => body(field)
  .optional({ values: 'null' })
  .isString().withMessage(`${label} must be text.`)
  .trim()
  .isLength({ max }).withMessage(`${label} must be at most ${max} characters.`);

const dateField = (field, label, { optional = false, location = body } = {}) => {
  const chain = location(field);
  return (optional ? chain.optional({ values: 'falsy' }) : chain)
    .custom((v) => dt.isValidDate(v)).withMessage(`${label} must be a valid date (YYYY-MM-DD).`);
};

const dateTimeField = (field, label, { optional = false, location = body } = {}) => {
  const chain = location(field);
  return (optional ? chain.optional({ values: 'falsy' }) : chain)
    .custom((v) => dt.isValidDateTime(v)).withMessage(`${label} must be a valid date and time.`)
    .customSanitizer((v) => dt.normalizeDateTime(v));
};

const paginationQuery = [
  query('page').optional().isInt({ min: 1 }).toInt(),
  query('limit').optional().isInt({ min: 1, max: 100 }).toInt(),
  query('search').optional().isString().trim().isLength({ max: 100 }),
];

const dateRangeQuery = [
  dateField('from', 'From date', { optional: true, location: query }),
  dateField('to', 'To date', { optional: true, location: query }),
];

module.exports = {
  idParam, password, name, email, phone, username, optionalText, dateField, dateTimeField,
  paginationQuery, dateRangeQuery,
};
