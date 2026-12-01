import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import config from '../config/env.js';

const make = (max, message, keyGenerator) => rateLimit({
    windowMs: config.rateLimit.windowMs,
    limit: max,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { message },
    ...(keyGenerator ? { keyGenerator } : {}),
});

export const generalLimiter = make(config.rateLimit.general, 'Too many requests, please try again later.');
export const authLimiter = make(config.rateLimit.auth, 'Too many authentication attempts, please try again later.');
// AI calls are costly: limit per authenticated user (falls back to IP).
export const aiLimiter = make(
    config.rateLimit.ai,
    'AI request limit reached, please try again later.',
    (req) => (req.user ? `u:${req.user._id}` : ipKeyGenerator(req.ip)),
);
