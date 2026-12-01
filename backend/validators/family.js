import { z } from 'zod';
import { text, optionalText, email, phone, bloodGroup, objectId } from './common.js';
import { FAMILY_ROLES } from '../services/familyAccess.js';

const healthProfile = z.object({
    bloodGroup: bloodGroup.optional(),
    allergies: z.array(text(80)).max(30).optional(),
    conditions: z.array(text(80)).max(30).optional(),
    medications: z.array(text(80)).max(50).optional(),
    emergencyContacts: z.array(z.object({ name: optionalText(80), phone, relation: optionalText(40) })).max(10).optional(),
});

export const createFamilySchema = z.object({ name: text(80) });
export const memberSchema = z.object({
    familyId: objectId,
    name: text(80),
    age: z.coerce.number().int().min(0).max(130).optional(),
    gender: optionalText(30),
    relation: optionalText(40),
    role: z.enum(FAMILY_ROLES).default('Viewer'),
    email: email.optional(), // linking an account grants that account access with this role
    healthProfile: healthProfile.optional(),
});
export const memberUpdateSchema = memberSchema.omit({ familyId: true }).partial().strict();
export const documentSchema = z.object({
    documentName: text(120),
    documentType: optionalText(60),
    filePath: text(500),
});
export const timelineEventSchema = z.object({
    eventType: z.enum(['ReminderTaken', 'ReminderMissed', 'ReminderSnoozed', 'Appointment', 'SymptomReport', 'Escalation']),
    details: z.object({
        medicine: optionalText(100), symptoms: optionalText(500), type: optionalText(100), status: optionalText(40),
    }).strict().optional(),
});
