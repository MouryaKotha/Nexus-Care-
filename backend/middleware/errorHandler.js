import logger from '../utils/logger.js';
import config from '../config/env.js';

export const notFoundHandler = (req, res) => {
    res.status(404).json({ message: `Route not found: ${req.method} ${req.originalUrl.split("?")[0]}` });
};

// eslint-disable-next-line no-unused-vars
export const errorHandler = (err, req, res, next) => {
    let status = err.status || err.statusCode || 500;
    let message = err.message;
    let details = err.details;

    // Normalise well-known library errors
    if (err.name === 'ValidationError' && err.errors) { // mongoose
        status = 400; message = 'Validation failed';
        details = Object.values(err.errors).map((e) => ({ field: e.path, message: e.message }));
    } else if (err.name === 'CastError') {
        status = 400; message = `Invalid ${err.path || 'identifier'}`;
    } else if (err.code === 11000) {
        status = 409; message = 'A record with the same unique value already exists';
    } else if (err.type === 'entity.parse.failed') {
        status = 400; message = 'Malformed JSON body';
    } else if (err.type === 'entity.too.large') {
        status = 413; message = 'Request body too large';
    }

    if (status >= 500) {
        if (err.expose) {
            // Deliberately user-facing 5xx (e.g. AI provider unavailable): keep the safe message
            (req.log || logger).warn({ msg: err.message, path: req.path }, 'Upstream/service error');
        } else {
            (req.log || logger).error({ err, path: req.path }, 'Unhandled error');
            // Never leak internals to the client
            message = 'Internal server error';
            details = undefined;
        }
    }

    const body = { message };
    if (details) body.details = details;
    if (!config.isProd && status >= 500) body.hint = 'See server logs';
    res.status(status).json(body);
};
