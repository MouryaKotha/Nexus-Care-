import { z } from 'zod';
import { text, optionalText, phone, bloodGroup, objectId, isoDate, email } from './common.js';

export const escalateSchema = z.object({
    patientName: optionalText(80),
    medicineName: text(120),
    time: optionalText(80),
    emergencyContact: z.string().trim().min(5).max(254).refine((v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) || /^\+?[\d\s()-]{7,20}$/.test(v), 'Contact must be a phone number or email'),
    escalationLevel: z.coerce.number().int().min(0).max(5).optional(),
    highPriority: z.boolean().optional(),
});

export const donorSchema = z.object({
    name: text(80),
    age: z.coerce.number().int().min(18).max(65),
    gender: z.enum(['Male', 'Female', 'Other']),
    bloodGroup,
    phone,
    location: text(100),
    lastDonationDate: z.coerce.date().max(new Date()).optional(),
    available: z.boolean().optional(),
});
export const donorUpdateSchema = z.object({ available: z.boolean().optional(), phone: phone.optional(), location: text(100).optional(), lastDonationDate: z.coerce.date().max(new Date()).optional() }).strict();

export const bloodRequestSchema = z.object({
    patientName: text(80),
    bloodGroup,
    unitsRequired: z.coerce.number().int().min(1).max(20),
    hospitalName: text(120),
    location: text(100),
    urgency: z.enum(['Normal', 'Urgent', 'Critical']),
    contactPhone: phone,
    neededBy: z.coerce.date().optional(),
});
export const bloodStockSchema = z.object({
    hospitalName: text(120), location: text(100), bloodGroup, unitsAvailable: z.coerce.number().int().min(0).max(100000),
});
export const matchParams = z.object({ bloodGroup, location: text(100) });

export const discussionSchema = z.object({
    title: text(150, 3),
    content: text(5000, 3),
    category: text(60),
    type: z.enum(['health', 'blood', 'tips', 'support']),
});

export const reviewSchema = z.object({
    doctorId: text(60),
    doctorName: text(120),
    rating: z.coerce.number().int().min(1).max(5),
    comment: text(2000, 3),
});

export const wellnessSchema = z.object({
    mood: z.enum(['Happy', 'Neutral', 'Stressed', 'Sad']),
    sleep: z.coerce.number().min(0).max(24),
    water: z.coerce.number().min(0).max(40),
    exercise: z.coerce.number().min(0).max(1440),
    energy: z.coerce.number().int().min(1).max(5),
});

export const activitySchema = z.object({ action: text(60), description: text(300) });

export const articleSchema = z.object({
    title: text(200, 3),
    content: text(50000, 10),
    category: z.enum(['Wellness', 'Mental Health', 'Nutrition', 'Medical News', 'Disease Prevention']),
    image: z.string().url().max(500).optional(),
    tags: z.array(text(30)).max(10).optional(),
    readTime: optionalText(20),
});

export const orderSchema = z.object({
    items: z.array(z.object({
        productId: objectId.optional(),
        _id: objectId.optional(),
        quantity: z.coerce.number().int().min(1).max(20).default(1),
    }).refine((i) => i.productId || i._id, 'productId required')).min(1).max(50),
});

export const prescriptionSchema = z.object({
    patientEmail: email,
    medicines: z.array(z.object({ name: text(100), dosage: optionalText(60), frequency: optionalText(60), duration: optionalText(60) })).min(1).max(30),
    notes: optionalText(1000),
});

export const bookConsultationSchema = z.object({
    doctorId: z.string().trim().min(1).max(64),
    mode: z.enum(['meet', 'google-meet', 'skype', 'audio']),
    time: text(60),
    date: isoDate.optional(),
    meetLink: z.string().url().max(300).optional().nullable(),
    skypeId: z.string().trim().max(100).optional().nullable(),
});
