export class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

// Parse a request body with a zod schema, or throw a 400 with field messages.
export function parse(schema, data) {
  const result = schema.safeParse(data ?? {});
  if (!result.success) {
    const fields = {};
    for (const issue of result.error.issues) fields[issue.path.join('.') || 'body'] = issue.message;
    throw new HttpError(400, 'Some fields need fixing', fields);
  }
  return result.data;
}

const CODES = { 400: 'VALIDATION_ERROR', 401: 'UNAUTHORISED', 403: 'FORBIDDEN', 404: 'NOT_FOUND', 409: 'CONFLICT', 429: 'RATE_LIMITED', 502: 'UPSTREAM_ERROR' };

// One error shape everywhere, as in the team's API contract:
// { "error": { "code": "NOT_FOUND", "message": "...", "fields": { ... } } }
export function errorBody(status, message, fields) {
  return { error: { code: CODES[status] || (status >= 500 ? 'INTERNAL' : 'BAD_REQUEST'), message, ...(fields ? { fields } : {}) } };
}

export function errorHandler(err, req, res, _next) {
  const status = err.status || (err.type === 'entity.parse.failed' ? 400 : 500);
  if (status >= 500) console.error(err);
  const message = status >= 500 ? 'Something went wrong on our side. Try again in a moment.' : err.message;
  res.status(status).json(errorBody(status, message, err.details));
}
