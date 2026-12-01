import { badRequest } from '../utils/httpError.js';

/**
 * validate(schema, 'body' | 'query' | 'params')
 * Parsed (trimmed / coerced / stripped) data replaces the original, so handlers
 * only ever see whitelisted fields (prevents mass-assignment).
 */
export const validate = (schema, source = 'body') => (req, res, next) => {
    const result = schema.safeParse(req[source] ?? {});
    if (!result.success) {
        const details = result.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message }));
        return next(badRequest('Validation failed', details));
    }
    // req.query is a getter in Express 5, so store parsed data on a dedicated property too.
    if (source === 'query') req.validatedQuery = result.data;
    else req[source] = result.data;
    next();
};
