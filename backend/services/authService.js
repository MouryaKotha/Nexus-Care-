import bcrypt from 'bcryptjs';
import { OAuth2Client } from 'google-auth-library';
import User from '../models/User.js';
import config from '../config/env.js';
import { sendEmail } from './emailService.js';
import { signAccessToken, signRefreshToken, sha256, createOpaqueToken } from '../utils/tokens.js';
import { HttpError } from '../utils/httpError.js';

const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 10);
const HOUR = 60 * 60 * 1000;

export const publicUser = (user) => ({
    _id: user._id,
    firstName: user.firstName,
    lastName: user.lastName,
    email: user.email,
    role: user.role,
    avatar: user.avatar || user.profilePic,
    emailVerified: user.emailVerified,
    doctorStatus: user.doctorStatus,
});

/** Issues a new access/refresh pair and stores only the refresh token hash. */
export const issueSession = async (user) => {
    const refreshToken = signRefreshToken(user._id);
    user.refreshTokenHash = sha256(refreshToken);
    user.lastLogin = new Date();
    await user.save();
    return { ...publicUser(user), token: signAccessToken(user._id), refreshToken };
};

export const hashPassword = (pw) => bcrypt.hash(pw, 12);

export const verifyCredentials = async (email, password) => {
    const user = await User.findOne({ email }).select('+password +refreshTokenHash');
    const ok = await bcrypt.compare(password, user?.password || DUMMY_HASH);
    if (!user || !user.password || !ok || user.isActive === false) {
        throw new HttpError(401, 'Invalid email or password');
    }
    return user;
};

/**
 * Sets a fresh verification token on the (unsaved) user document and returns a function that sends the e-mail.
 * Splitting it avoids saving the same document twice in parallel.
 */
export const prepareVerificationEmail = (user) => {
    const { token, hash } = createOpaqueToken();
    user.emailVerificationTokenHash = hash;
    user.emailVerificationExpires = new Date(Date.now() + 24 * HOUR);
    const link = `${config.publicUrl}/verify-email.html?token=${token}`;
    return () => sendEmail({
        to: user.email,
        subject: 'Verify your Nexus Care email',
        text: `Hi ${user.firstName},\n\nConfirm your email address: ${link}\n\nThis link expires in 24 hours. If you did not create an account, ignore this message.`,
        html: `<p>Hi ${escapeHtml(user.firstName)},</p><p><a href="${link}">Confirm your email address</a></p><p>This link expires in 24 hours. If you did not create an account, ignore this message.</p>`,
    });
};

export const sendVerificationEmail = async (user) => {
    const send = prepareVerificationEmail(user);
    await user.save();
    await send();
};

export const sendPasswordResetEmail = async (user) => {
    const { token, hash } = createOpaqueToken();
    user.passwordResetTokenHash = hash;
    user.passwordResetExpires = new Date(Date.now() + HOUR);
    await user.save();
    const link = `${config.publicUrl}/reset-password.html?token=${token}`;
    await sendEmail({
        to: user.email,
        subject: 'Reset your Nexus Care password',
        text: `Hi ${user.firstName},\n\nReset your password: ${link}\n\nThis link expires in 1 hour. If you did not request this, ignore this message.`,
        html: `<p>Hi ${escapeHtml(user.firstName)},</p><p><a href="${link}">Reset your password</a></p><p>This link expires in 1 hour. If you did not request this, ignore this message.</p>`,
    });
};

export function escapeHtml(s = '') {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// Google ID-token verification (signature, audience, expiry and issuer are all checked by the library).
export const googleVerifier = {
    async verify(idToken) {
        if (!config.google.clientId) throw new HttpError(501, 'Google sign-in is not configured on this server');
        const client = new OAuth2Client(config.google.clientId);
        try {
            const ticket = await client.verifyIdToken({ idToken, audience: config.google.clientId });
            return ticket.getPayload();
        } catch {
            throw new HttpError(401, 'Invalid Google credential');
        }
    },
};
