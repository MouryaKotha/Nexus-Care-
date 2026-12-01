export class HttpError extends Error {
    constructor(status, message, details) {
        super(message);
        this.status = status;
        this.details = details;
        this.expose = true;
    }
}
export const badRequest = (m, d) => new HttpError(400, m, d);
export const unauthorized = (m = 'Not authorized') => new HttpError(401, m);
export const forbidden = (m = 'Forbidden') => new HttpError(403, m);
export const notFound = (m = 'Not found') => new HttpError(404, m);
export const conflict = (m = 'Conflict') => new HttpError(409, m);

/** Wrap async route handlers so rejections reach the central error handler (Express 5 does this natively, kept for clarity). */
export const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
