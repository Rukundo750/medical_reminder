const AppError = require('../utils/AppError');

function notFound(req, res, next) {
  next(AppError.notFound(`Route not found: ${req.method} ${req.originalUrl}`));
}

/**
 * Central error handler. Known errors return their message; unexpected ones
 * are logged server-side and return a generic message so internal details
 * (SQL, stack traces) never reach the browser (SRS 4.1, 4.4).
 */
// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  if (err instanceof AppError) {
    return res.status(err.status).json({ success: false, message: err.message, ...(err.details || {}) });
  }
  if (err.code === 'ER_DUP_ENTRY') {
    const field = /for key '(?:[\w]+\.)?uq_\w+?_(\w+)'/.exec(err.sqlMessage || '')?.[1];
    const message = field ? `That ${field.replace(/_/g, ' ')} is already in use.` : 'This record already exists.';
    return res.status(409).json({ success: false, message });
  }
  if (err.code === 'ER_NO_REFERENCED_ROW_2' || err.code === 'ER_NO_REFERENCED_ROW') {
    return res.status(400).json({ success: false, message: 'A referenced record does not exist.' });
  }
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ success: false, message: 'Invalid JSON in request body.' });
  }
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ success: false, message: 'Request body is too large.' });
  }
  // Log without the request body (it may contain passwords).
  console.error(`[error] ${req.method} ${req.originalUrl}:`, err.stack || err.message);
  return res.status(500).json({ success: false, message: 'An unexpected error occurred. Please try again.' });
}

module.exports = { notFound, errorHandler };
