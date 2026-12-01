import User from '../models/User.js';
import {
    publicUser, issueSession, hashPassword, verifyCredentials, sendVerificationEmail, prepareVerificationEmail,
    sendPasswordResetEmail, googleVerifier,
} from '../services/authService.js';
import { verifyRefreshToken, sha256 } from '../utils/tokens.js';
import { HttpError, badRequest, conflict } from '../utils/httpError.js';
import bcrypt from 'bcryptjs';

// POST /api/auth/register
export const registerUser = async (req, res) => {
    const b = req.body;
    if (await User.exists({ email: b.email })) throw conflict('An account with this email already exists');

    const isDoctor = b.role === 'doctor';
    const user = await User.create({
        firstName: b.firstName,
        lastName: b.lastName,
        email: b.email,
        password: await hashPassword(b.password),
        role: b.role, // validated to be patient|doctor - never admin
        phoneNumber: b.phoneNumber,
        gender: b.gender,
        dateOfBirth: b.dateOfBirth,
        bloodGroup: b.bloodGroup,
        authProvider: 'local',
        ...(isDoctor && {
            specialization: b.specialization,
            hospital: b.hospital,
            experienceYears: b.experienceYears,
            licenseNumber: b.licenseNumber,
            doctorStatus: 'pending',
        }),
    });

    const sendMail = prepareVerificationEmail(user);
    const session = await issueSession(user); // single save (token hashes + session)
    sendMail().catch(() => {});
    res.status(201).json(session);
};

// POST /api/auth/login
export const loginUser = async (req, res) => {
    const user = await verifyCredentials(req.body.email, req.body.password);
    res.json(await issueSession(user));
};

// POST /api/auth/google-login  { credential: <Google ID token> }
export const googleLogin = async (req, res) => {
    const payload = await googleVerifier.verify(req.body.credential);
    if (!payload?.email || !payload.email_verified) throw new HttpError(401, 'Google account email is not verified');

    const email = payload.email.toLowerCase();
    let user = await User.findOne({ email }).select('+refreshTokenHash');
    if (user && user.isActive === false) throw new HttpError(403, 'Account disabled');

    if (!user) {
        user = await User.create({
            firstName: (payload.given_name || payload.name || 'User').slice(0, 60),
            lastName: (payload.family_name || '-').slice(0, 60),
            email,
            role: 'patient', // never derived from client input
            avatar: payload.picture,
            authProvider: 'google',
            googleId: payload.sub,
            emailVerified: true,
        });
    } else {
        if (user.googleId && user.googleId !== payload.sub) throw new HttpError(401, 'Google account mismatch');
        user.googleId = payload.sub;
        user.emailVerified = true;
        if (!user.avatar && payload.picture) user.avatar = payload.picture;
    }
    res.json(await issueSession(user));
};

// POST /api/auth/refresh  (rotating refresh tokens)
export const refreshToken = async (req, res) => {
    const token = req.body.token || req.body.refreshToken;
    let decoded;
    try {
        decoded = verifyRefreshToken(token);
    } catch {
        throw new HttpError(403, 'Refresh token expired or invalid');
    }
    const user = await User.findById(decoded.id).select('+refreshTokenHash');
    if (!user || user.isActive === false || !user.refreshTokenHash || user.refreshTokenHash !== sha256(token)) {
        // Possible token reuse: revoke the stored session.
        if (user) { user.refreshTokenHash = undefined; await user.save(); }
        throw new HttpError(403, 'Invalid refresh token');
    }
    const session = await issueSession(user);
    res.json({ token: session.token, refreshToken: session.refreshToken });
};

// POST /api/auth/logout
export const logoutUser = async (req, res) => {
    await User.updateOne({ _id: req.user._id }, { $unset: { refreshTokenHash: 1 } });
    res.json({ message: 'Logged out successfully' });
};

// GET /api/auth/profile
export const getUserProfile = async (req, res) => {
    res.json(req.user);
};

// PATCH /api/auth/profile
export const updateProfile = async (req, res) => {
    const { currentPassword, newPassword, ...fields } = req.body;
    const user = await User.findById(req.user._id).select('+password');

    const doctorOnly = ['bio', 'hospital', 'specialization', 'consultationFee', 'acceptingPatients', 'contactPhone', 'languages', 'education', 'availableDays', 'slotTimes'];
    for (const key of Object.keys(fields)) {
        if (doctorOnly.includes(key) && user.role !== 'doctor') continue;
        user[key] = fields[key];
    }
    if (newPassword) {
        if (!user.password || !currentPassword || !(await bcrypt.compare(currentPassword, user.password))) {
            throw badRequest('Current password is incorrect');
        }
        user.password = await hashPassword(newPassword);
        user.refreshTokenHash = undefined; // sign out other sessions
    }
    await user.save();
    res.json(user.toSafeJSON());
};

// POST /api/auth/verify-email
export const verifyEmail = async (req, res) => {
    const user = await User.findOne({
        emailVerificationTokenHash: sha256(req.body.token),
        emailVerificationExpires: { $gt: new Date() },
    }).select('+emailVerificationTokenHash +emailVerificationExpires');
    if (!user) throw badRequest('Verification link is invalid or has expired');
    user.emailVerified = true;
    user.emailVerificationTokenHash = undefined;
    user.emailVerificationExpires = undefined;
    await user.save();
    res.json({ message: 'Email verified successfully' });
};

// POST /api/auth/resend-verification (authenticated)
export const resendVerification = async (req, res) => {
    const user = await User.findById(req.user._id);
    if (user.emailVerified) return res.json({ message: 'Email already verified' });
    await sendVerificationEmail(user);
    res.json({ message: 'Verification email sent' });
};

// POST /api/auth/forgot-password - always answers the same to avoid account enumeration
export const forgotPassword = async (req, res) => {
    const user = await User.findOne({ email: req.body.email });
    if (user && user.isActive !== false && user.authProvider === 'local') {
        await sendPasswordResetEmail(user);
    }
    res.json({ message: 'If an account exists for that email, a reset link has been sent.' });
};

// POST /api/auth/reset-password
export const resetPassword = async (req, res) => {
    const user = await User.findOne({
        passwordResetTokenHash: sha256(req.body.token),
        passwordResetExpires: { $gt: new Date() },
    }).select('+passwordResetTokenHash +passwordResetExpires +refreshTokenHash');
    if (!user) throw badRequest('Reset link is invalid or has expired');
    user.password = await hashPassword(req.body.password);
    user.passwordResetTokenHash = undefined;
    user.passwordResetExpires = undefined;
    user.refreshTokenHash = undefined; // revoke all sessions
    await user.save();
    res.json({ message: 'Password updated. Please log in with your new password.' });
};

export { publicUser };
