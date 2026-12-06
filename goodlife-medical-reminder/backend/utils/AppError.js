/** An error with an HTTP status code that is safe to show to the client. */
class AppError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }

  static badRequest(msg, details) { return new AppError(400, msg, details); }
  static unauthorized(msg = 'Please log in to continue.') { return new AppError(401, msg); }
  static forbidden(msg = 'You do not have permission to perform this action.') { return new AppError(403, msg); }
  static notFound(msg = 'Record not found.') { return new AppError(404, msg); }
  static conflict(msg) { return new AppError(409, msg); }
}

module.exports = AppError;
