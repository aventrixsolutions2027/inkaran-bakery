/**
 * Central Express error handling middleware.
 */
function notFoundHandler(req, res, next) {
  const err = new Error(`Route not found: ${req.originalUrl}`);
  err.statusCode = 404;
  next(err);
}

function errorHandler(err, req, res, _next) {
  let statusCode = err.statusCode || (err.name === 'ValidationError' ? 400 : 500);
  let message = err.message || 'Internal server error';

  if (err.code === 'ER_DUP_ENTRY' || err.errno === 1062) {
    statusCode = 409;
    message = 'Duplicate entry: a record with this unique value (e.g. SKU, username, or invoice number) already exists.';
  } else if (err.code === 'ER_BAD_FIELD_ERROR' || err.code === 'ER_TRUNCATED_WRONG_VALUE') {
    statusCode = 400;
  }

  res.status(statusCode).json({
    success: false,
    message,
    ...(process.env.NODE_ENV === 'development' ? { stack: err.stack } : {}),
  });
}

module.exports = { notFoundHandler, errorHandler };
