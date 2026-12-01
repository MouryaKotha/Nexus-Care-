import express from 'express';
import * as c from '../controllers/authController.js';
import { protect } from '../middleware/auth.js';
import { authLimiter } from '../middleware/rateLimiters.js';
import { validate } from '../middleware/validate.js';
import * as v from '../validators/auth.js';

const router = express.Router();

router.post('/register', authLimiter, validate(v.registerSchema), c.registerUser);
router.post('/login', authLimiter, validate(v.loginSchema), c.loginUser);
router.post('/google-login', authLimiter, validate(v.googleSchema), c.googleLogin);
router.post('/refresh', authLimiter, validate(v.refreshSchema), c.refreshToken);
router.post('/logout', protect, c.logoutUser);
router.get('/profile', protect, c.getUserProfile);
router.patch('/profile', protect, validate(v.updateProfileSchema), c.updateProfile);
router.post('/verify-email', authLimiter, validate(v.verifyEmailSchema), c.verifyEmail);
router.post('/resend-verification', protect, authLimiter, c.resendVerification);
router.post('/forgot-password', authLimiter, validate(v.forgotPasswordSchema), c.forgotPassword);
router.post('/reset-password', authLimiter, validate(v.resetPasswordSchema), c.resetPassword);

export default router;
