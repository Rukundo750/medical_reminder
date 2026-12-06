const { validationResult, matchedData } = require('express-validator');
const AppError = require('../utils/AppError');

/**
 * Run after express-validator chains. Rejects the request with a 422 and a
 * list of readable messages; otherwise replaces req.body with only the
 * validated fields so unexpected fields are ignored (SRS 4.1).
 */
function validate(req, res, next) {
  const result = validationResult(req);
  if (!result.isEmpty()) {
    const errors = result.array({ onlyFirstError: true }).map((e) => ({ field: e.path, message: e.msg }));
    return next(new AppError(422, 'Please correct the highlighted fields.', { errors }));
  }
  req.validated = matchedData(req, { locations: ['body'], includeOptionals: false });
  req.filters = matchedData(req, { locations: ['query'], includeOptionals: false });
  return next();
}

module.exports = validate;
