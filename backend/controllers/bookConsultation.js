import Appointment from '../models/Appointment.js';
import { findApprovedDoctor, displayName } from '../services/doctorService.js';
import { notifyUser } from '../services/notificationService.js';
import { badRequest, conflict } from '../utils/httpError.js';

const MODES = { meet: 'google-meet', 'google-meet': 'google-meet', skype: 'skype', audio: 'audio' };

/** Telemedicine booking: stored as a real appointment for a registered, approved doctor. */
export const bookConsultationHandler = async (req, res) => {
    const { doctorId, mode, time, date, meetLink, skypeId } = req.body;
    const doc = await findApprovedDoctor(doctorId);
    if (!doc) throw badRequest('Selected doctor is not available');
    if (mode === 'skype' && !skypeId) throw badRequest('Skype ID is required for Skype consultations');

    const day = date || new Date().toISOString().slice(0, 10);
    const note = [meetLink && `Meet link: ${meetLink}`, skypeId && `Skype: ${skypeId}`].filter(Boolean).join(' | ');
    if (await Appointment.exists({ doctorId: doc._id, date: day, time, status: { $in: ['pending', 'confirmed'] } })) {
        throw conflict('That time slot is already booked');
    }
    try {
        const appt = await Appointment.create({
            user: req.user._id, doctorId: doc._id, doctor: displayName(doc),
            name: `${req.user.firstName} ${req.user.lastName}`, email: req.user.email,
            date: day, time, mode: MODES[mode], symptoms: note || undefined, status: 'pending',
        });
        await notifyUser(doc._id, { title: 'New consultation request', message: `${req.user.firstName} requested a ${MODES[mode]} consultation at ${time}.`, type: 'Appointment' });
        res.status(201).json({ success: true, message: 'Consultation requested. You will be notified once the doctor confirms.', booking: { id: appt._id, doctorId, mode: appt.mode, time, date: day, status: appt.status } });
    } catch (err) {
        if (err.code === 11000) throw conflict('That time slot is already booked');
        throw err;
    }
};
