import { z } from 'zod';
import { text, optionalText, email, password, phone, bloodGroup } from './common.js';

const doctorFields = {
    specialization: optionalText(100),
    hospital: optionalText(150),
    experienceYears: z.coerce.number().int().min(0).max(70).optional(),
    licenseNumber: optionalText(60),
};

// NOTE: "admin" is intentionally NOT accepted here. Admins are created with `npm run create-admin`.
export const registerSchema = z.object({
    firstName: text(60),
    lastName: text(60),
    email,
    password,
    role: z.enum(['patient', 'doctor']).default('patient'),
    phoneNumber: phone.optional(),
    gender: z.enum(['Male', 'Female', 'Other', 'Prefer not to say']).optional(),
    dateOfBirth: z.coerce.date().max(new Date(), 'Date of birth cannot be in the future').optional(),
    bloodGroup: bloodGroup.optional(),
    ...doctorFields,
}).superRefine((v, ctx) => {
    if (v.role === 'doctor') {
        for (const f of ['specialization', 'licenseNumber']) {
            if (!v[f]) ctx.addIssue({ code: 'custom', path: [f], message: 'Required for doctors' });
        }
    }
});

export const loginSchema = z.object({ email, password: z.string().min(1).max(128) });
export const refreshSchema = z.object({ token: z.string().min(10).max(2000).optional(), refreshToken: z.string().min(10).max(2000).optional() })
    .refine((v) => v.token || v.refreshToken, { message: 'Refresh token required' });
export const googleSchema = z.object({ credential: z.string().min(20).max(5000) });
export const verifyEmailSchema = z.object({ token: z.string().length(64).regex(/^[a-f0-9]+$/) });
export const forgotPasswordSchema = z.object({ email });
export const resetPasswordSchema = z.object({ token: z.string().length(64).regex(/^[a-f0-9]+$/), password });

export const updateProfileSchema = z.object({
    firstName: text(60).optional(),
    lastName: text(60).optional(),
    phoneNumber: phone.optional(),
    gender: z.enum(['Male', 'Female', 'Other', 'Prefer not to say']).optional(),
    dateOfBirth: z.coerce.date().max(new Date()).optional(),
    bloodGroup: bloodGroup.optional(),
    bio: optionalText(2000),
    hospital: optionalText(150),
    specialization: optionalText(100),
    consultationFee: z.coerce.number().min(0).max(100000).optional(),
    acceptingPatients: z.boolean().optional(),
    contactPhone: phone.optional(),
    languages: z.array(text(30)).max(10).optional(),
    education: z.array(text(150)).max(10).optional(),
    availableDays: z.array(z.enum(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'])).max(7).optional(),
    slotTimes: z.array(z.string().trim().regex(/^\d{1,2}:\d{2}\s?(AM|PM)$/i)).max(24).optional(),
    currentPassword: z.string().max(128).optional(),
    newPassword: password.optional(),
}).strict();
