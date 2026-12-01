/**
 * Removes MongoDB operator injection ({"$gt": ""}) and prototype pollution keys
 * from request bodies, query strings and params. HTML is handled by output
 * escaping on the client and by text cleaning in the validators.
 */
const isDangerousKey = (k) => k.startsWith('$') || k.includes('.') || k === '__proto__' || k === 'constructor' || k === 'prototype';

const clean = (value, depth = 0) => {
    if (depth > 12) return undefined;
    if (Array.isArray(value)) return value.map((v) => clean(v, depth + 1));
    if (value && typeof value === 'object') {
        const out = {};
        for (const [k, v] of Object.entries(value)) {
            if (isDangerousKey(k)) continue;
            out[k] = clean(v, depth + 1);
        }
        return out;
    }
    return value;
};

export const sanitizeRequest = (req, res, next) => {
    if (req.body && typeof req.body === 'object') req.body = clean(req.body);
    if (req.params && typeof req.params === 'object') req.params = clean(req.params);
    // req.query is read-only in Express 5; handlers must use validated data, but strip anyway for safety.
    try {
        const q = clean({ ...req.query });
        Object.defineProperty(req, 'query', { value: q, writable: true, configurable: true });
    } catch { /* ignore */ }
    next();
};
