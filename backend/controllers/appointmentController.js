import Appointment from '../models/Appointment.js';
import { findApprovedDoctor, displayName } from '../services/doctorService.js';
import { notifyUser } from '../services/notificationService.js';
import { recordActivity } from '../services/activityService.js';
import { badRequest, conflict, forbidden, notFound } from '../utils/httpError.js';

const isParticipant = (appt, user) =>
    user.role === 'admin' || String(appt.user) === String(user._id) || (appt.doctorId && String(appt.doctorId) === String(user._id));
const isDoctorOf = (appt, user) => user.role === 'admin' || (appt.doctorId && String(appt.doctorId) === String(user._id));
const isPatientOf = (appt, user) => user.role === 'admin' || String(appt.user) === String(user._id);
const ACTIVE = ['pending', 'confirmed'];

const load = async (req) => {
    const appt = await Appointment.findById(req.params.id);
    if (!appt || !isParticipant(appt, req.user)) throw notFound('Appointment not found');
    return appt;
};

/** Application-level slot check (the unique partial index remains as the race-condition backstop). */
const assertSlotFree = async (appt) => {
    if (!appt.doctorId) return;
    const clash = await Appointment.exists({
        _id: { $ne: appt._id }, doctorId: appt.doctorId, date: appt.date, time: appt.time, status: { $in: ACTIVE },
    });
    if (clash) throw conflict('That time slot is already booked');
};

const saveOrConflict = async (appt) => {
    await assertSlotFree(appt);
    try { await appt.save(); } catch (err) {
        if (err.code === 11000) throw conflict('That time slot is already booked');
        throw err;
    }
};

const setStatus = (appt, status, user, reason) => {
    appt.status = status;
    appt.statusReason = reason;
    appt.statusChangedBy = user._id;
    appt.statusChangedAt = new Date();
};

// POST /api/appointments/book
export const book = async (req, res) => {
    const b = req.body;
    let doctorName = b.doctor;
    let doctorId;
    if (b.doctorId) {
        const doc = await findApprovedDoctor(b.doctorId);
        if (!doc) throw badRequest('Selected doctor is not available');
        if (String(doc._id) === String(req.user._id)) throw badRequest('You cannot book an appointment with yourself');
        doctorId = doc._id;
        doctorName = displayName(doc);
    }
    // Whitelisted fields only - status/user are never taken from the client.
    const appt = new Appointment({
        user: req.user._id, doctorId, doctor: doctorName,
        name: b.name, email: b.email, date: b.date, time: b.time, mode: b.mode, symptoms: b.symptoms,
        status: 'pending',
    });
    await saveOrConflict(appt);

    await notifyUser(req.user._id, { title: 'Appointment requested', message: `Your appointment with ${doctorName} on ${b.date} at ${b.time} is awaiting confirmation.`, type: 'Appointment' });
    if (doctorId) await notifyUser(doctorId, { title: 'New appointment request', message: `${b.name} requested ${b.date} at ${b.time}.`, type: 'Appointment' });

    await recordActivity(req.user._id, 'Appointment booked', `With ${doctorName} on ${b.date} at ${b.time}`);
    res.status(201).json({ message: 'Appointment booked successfully', data: appt });
};

// GET /api/appointments
export const list = async (req, res) => {
    const { status, from, to, page, limit } = req.validatedQuery;
    const filter = req.user.role === 'admin' ? {} : req.user.role === 'doctor'
        ? { $or: [{ doctorId: req.user._id }, { user: req.user._id }] }
        : { user: req.user._id };
    if (status) filter.status = status;
    if (from || to) filter.date = { ...(from && { $gte: from }), ...(to && { $lte: to }) };
    const items = await Appointment.find(filter).sort({ date: 1, time: 1 }).skip((page - 1) * limit).limit(limit);
    res.status(200).json(items);
};

export const getOne = async (req, res) => res.json(await load(req));

// PATCH /api/appointments/:id/cancel  (patient or doctor)
export const cancel = async (req, res) => {
    const appt = await load(req);
    if (!ACTIVE.includes(appt.status)) throw badRequest(`A ${appt.status} appointment cannot be cancelled`);
    setStatus(appt, 'cancelled', req.user, req.body.reason);
    await appt.save();
    await recordActivity(req.user._id, 'Appointment cancelled', `${appt.doctor} on ${appt.date} at ${appt.time}`);
    const other = isPatientOf(appt, req.user) && String(appt.user) === String(req.user._id) ? appt.doctorId : appt.user;
    await notifyUser(other, { title: 'Appointment cancelled', message: `Appointment on ${appt.date} at ${appt.time} was cancelled.`, type: 'Appointment' });
    res.json(appt);
};

// PATCH /api/appointments/:id/reschedule (patient or doctor) -> needs (re)confirmation by the doctor
export const reschedule = async (req, res) => {
    const appt = await load(req);
    if (!ACTIVE.includes(appt.status)) throw badRequest(`A ${appt.status} appointment cannot be rescheduled`);
    appt.date = req.body.date;
    appt.time = req.body.time;
    setStatus(appt, appt.doctorId && isDoctorOf(appt, req.user) && String(appt.user) !== String(req.user._id) ? 'confirmed' : 'pending', req.user);
    await saveOrConflict(appt);
    const other = String(appt.user) === String(req.user._id) ? appt.doctorId : appt.user;
    await notifyUser(other, { title: 'Appointment rescheduled', message: `Appointment moved to ${appt.date} at ${appt.time}.`, type: 'Appointment' });
    res.json(appt);
};

const doctorAction = (status, label) => async (req, res) => {
    const appt = await load(req);
    if (!isDoctorOf(appt, req.user)) throw forbidden('Only the assigned doctor can do this');
    const allowedFrom = status === 'completed' ? ['confirmed'] : ['pending'];
    if (!allowedFrom.includes(appt.status)) throw badRequest(`Cannot ${label} an appointment that is ${appt.status}`);
    setStatus(appt, status, req.user, req.body?.reason);
    await appt.save();
    await notifyUser(appt.user, { title: `Appointment ${status}`, message: `Your appointment with ${appt.doctor} on ${appt.date} at ${appt.time} was ${status}.`, type: 'Appointment', email: status === 'confirmed' });
    res.json(appt);
};
export const confirm = doctorAction('confirmed', 'confirm');
export const reject = doctorAction('rejected', 'reject');
export const complete = doctorAction('completed', 'complete');

// GET /api/appointments/doctor/dashboard
export const doctorDashboard = async (req, res) => {
    const today = new Date().toISOString().slice(0, 10);
    const mine = { doctorId: req.user._id };
    const [pending, upcoming, todays, counts] = await Promise.all([
        Appointment.find({ ...mine, status: 'pending' }).sort({ date: 1, time: 1 }).limit(50),
        Appointment.find({ ...mine, status: 'confirmed', date: { $gte: today } }).sort({ date: 1, time: 1 }).limit(50),
        Appointment.find({ ...mine, status: { $in: ACTIVE }, date: today }).sort({ time: 1 }),
        Appointment.aggregate([{ $match: mine }, { $group: { _id: '$status', n: { $sum: 1 } } }]),
    ]);
    res.json({
        doctorStatus: req.user.doctorStatus,
        counts: Object.fromEntries(counts.map((c) => [c._id, c.n])),
        today: todays, pending, upcoming,
    });
};
