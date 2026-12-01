import { z } from 'zod';
import User from '../models/User.js';
import Appointment from '../models/Appointment.js';
import { PUBLIC_DOCTOR_FIELDS, publicDoctor, findApprovedDoctor } from '../services/doctorService.js';
import { escapeRegex, isoDate, objectId } from '../validators/common.js';
import { notFound } from '../utils/httpError.js';

export const listQuery = z.object({
    q: z.string().trim().max(80).optional(),
    specialization: z.string().trim().max(100).optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(50),
});
export const slotsQuery = z.object({ date: isoDate });
export const doctorIdParam = z.object({ id: objectId });

// GET /api/doctors   (public: approved doctors only, no private data)
export const listDoctors = async (req, res) => {
    const { q, specialization, page, limit } = req.validatedQuery;
    const filter = { role: 'doctor', doctorStatus: 'approved', isActive: { $ne: false } };
    if (specialization) filter.specialization = new RegExp(`^${escapeRegex(specialization)}$`, 'i');
    if (q) {
        const rx = new RegExp(escapeRegex(q), 'i');
        filter.$or = [{ firstName: rx }, { lastName: rx }, { specialization: rx }, { hospital: rx }];
    }
    const [docs, total] = await Promise.all([
        User.find(filter).select(PUBLIC_DOCTOR_FIELDS).sort({ rating: -1, experienceYears: -1 }).skip((page - 1) * limit).limit(limit),
        User.countDocuments(filter),
    ]);
    res.json({ total, page, doctors: docs.map(publicDoctor) });
};

export const getDoctor = async (req, res) => {
    const doc = await findApprovedDoctor(req.params.id);
    if (!doc) throw notFound('Doctor not found');
    res.json(publicDoctor(doc));
};

// GET /api/doctors/:id/slots?date=YYYY-MM-DD  -> free slots for that day
export const getSlots = async (req, res) => {
    const doc = await findApprovedDoctor(req.params.id);
    if (!doc) throw notFound('Doctor not found');
    const { date } = req.validatedQuery;
    const day = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(`${date}T00:00:00Z`).getUTCDay()];
    const works = !doc.availableDays?.length || doc.availableDays.includes(day);
    const booked = await Appointment.find({ doctorId: doc._id, date, status: { $in: ['pending', 'confirmed'] } }).distinct('time');
    const slots = works ? (doc.slotTimes || []).filter((t) => !booked.includes(t)) : [];
    res.json({ date, available: slots, booked });
};
