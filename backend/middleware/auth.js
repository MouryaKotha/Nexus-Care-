import User from '../models/User.js';
import { verifyAccessToken } from '../utils/tokens.js';
import { unauthorized, forbidden } from '../utils/httpError.js';

const extractToken = (req) => {
    const header = req.headers.authorization || '';
    const [scheme, token] = header.split(' ');
    return scheme === 'Bearer' && token ? token : null;
};

const loadUser = async (token) => {
    let decoded;
    try {
        decoded = verifyAccessToken(token);
    } catch {
        throw unauthorized('Not authorized, token failed');
    }
    const user = await User.findById(decoded.id).select('-password -refreshTokenHash -emailVerificationTokenHash -passwordResetTokenHash');
    if (!user || user.isActive === false) throw unauthorized('Not authorized, user no longer exists');
    return user;
};

/** Requires a valid access token. Sets req.user. */
export const protect = async (req, res, next) => {
    try {
        const token = extractToken(req);
        if (!token) throw unauthorized('Not authorized, no token');
        req.user = await loadUser(token);
        next();
    } catch (err) {
        next(err);
    }
};

/** Sets req.user when a valid token is present, but never rejects. */
export const optionalAuth = async (req, res, next) => {
    try {
        const token = extractToken(req);
        if (token) req.user = await loadUser(token);
    } catch { /* anonymous */ }
    next();
};

/** Role gate: authorize('doctor', 'admin'). Must run after protect. */
export const authorize = (...roles) => (req, res, next) => {
    if (!req.user) return next(unauthorized());
    if (!roles.includes(req.user.role)) return next(forbidden(`Requires one of the following roles: ${roles.join(', ')}`));
    next();
};

export const admin = authorize('admin');
export const doctorAdmin = authorize('doctor', 'admin');
