import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import config from '../config/env.js';

export const signAccessToken = (userId) =>
    jwt.sign({ id: String(userId), type: 'access' }, config.jwt.accessSecret, { expiresIn: config.jwt.accessTtl });

export const signRefreshToken = (userId) =>
    jwt.sign({ id: String(userId), type: 'refresh', jti: crypto.randomUUID() }, config.jwt.refreshSecret, { expiresIn: config.jwt.refreshTtl });

export const verifyAccessToken = (token) => {
    const decoded = jwt.verify(token, config.jwt.accessSecret);
    if (decoded.type !== 'access') throw new Error('Wrong token type');
    return decoded;
};

export const verifyRefreshToken = (token) => {
    const decoded = jwt.verify(token, config.jwt.refreshSecret);
    if (decoded.type !== 'refresh') throw new Error('Wrong token type');
    return decoded;
};

/** One-way hash used to store refresh / verification / reset tokens at rest. */
export const sha256 = (value) => crypto.createHash('sha256').update(String(value)).digest('hex');

/** Random URL-safe token + its stored hash. */
export const createOpaqueToken = () => {
    const token = crypto.randomBytes(32).toString('hex');
    return { token, hash: sha256(token) };
};
