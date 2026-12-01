import { z } from 'zod';
import mongoose from 'mongoose';

// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
const TAGS = /<\/?[a-z][^>]*>/gi;

/** Trimmed string with control characters and HTML tags removed. */
export const text = (max = 500, min = 1) =>
    z.string().transform((s) => s.replace(CONTROL, '').replace(TAGS, '').trim()).pipe(z.string().min(min, 'Required').max(max, `Must be at most ${max} characters`));

export const optionalText = (max = 500) => text(max, 0).optional().transform((v) => (v === '' ? undefined : v));

export const email = z.string().trim().toLowerCase().email('Invalid email address').max(254);
export const password = z.string().min(8, 'Password must be at least 8 characters').max(128)
    .refine((p) => /[A-Za-z]/.test(p) && /\d/.test(p), 'Password must contain letters and numbers');
export const phone = z.string().trim().regex(/^[+]?[\d\s()-]{7,20}$/, 'Invalid phone number');
export const objectId = z.string().refine((v) => mongoose.isValidObjectId(v), 'Invalid id');
export const bloodGroup = z.enum(['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']);
export const langCode = z.enum(['en', 'hi', 'te']).catch('en').default('en');
export const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD');

export const idParam = z.object({ id: objectId });

/** Escape user text for use inside a RegExp (prevents ReDoS / regex injection). */
export const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
