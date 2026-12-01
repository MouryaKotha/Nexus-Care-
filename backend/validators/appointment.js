import { z } from 'zod';
import { text, optionalText, email, objectId, isoDate } from './common.js';

const futureDate = isoDate.refine((d) => {
    const today = new Date(); today.setUTCHours(0, 0, 0, 0);
    return new Date(`${d}T00:00:00Z`) >= new Date(today.getTime() - 24 * 3600 * 1000); // tolerate timezone differences
}, 'Date cannot be in the past');

const timeStr = z.string().trim().min(3).max(20);

export const bookSchema = z.object({
    name: text(120),
    email,
    doctor: text(120),
    doctorId: objectId.optional(),
    date: futureDate,
    time: timeStr,
    mode: z.enum(['in-person', 'google-meet', 'skype', 'audio']).default('in-person'),
    symptoms: optionalText(2000),
});
export const rescheduleSchema = z.object({ date: futureDate, time: timeStr });
export const reasonSchema = z.object({ reason: optionalText(500) });
export const listSchema = z.object({
    status: z.enum(['pending', 'confirmed', 'cancelled', 'completed', 'rejected']).optional(),
    from: isoDate.optional(),
    to: isoDate.optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(50),
});
