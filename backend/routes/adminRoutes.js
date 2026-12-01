import express from 'express';
import { z } from 'zod';
import User from '../models/User.js';
import { protect, admin } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { idParam } from '../validators/common.js';
import { notFound } from '../utils/httpError.js';
import { notifyUser } from '../services/notificationService.js';

const router = express.Router();
router.use(protect, admin);

router.get('/doctors', validate(z.object({ status: z.enum(['pending', 'approved', 'rejected']).optional() }), 'query'), async (req, res) => {
    const filter = { role: 'doctor', ...(req.validatedQuery.status && { doctorStatus: req.validatedQuery.status }) };
    res.json(await User.find(filter).select('firstName lastName email specialization licenseNumber hospital experienceYears doctorStatus createdAt').sort({ createdAt: -1 }).limit(200));
});

router.patch('/doctors/:id/status', validate(idParam, 'params'), validate(z.object({ status: z.enum(['approved', 'rejected', 'pending']) })), async (req, res) => {
    const doctor = await User.findOne({ _id: req.params.id, role: 'doctor' });
    if (!doctor) throw notFound('Doctor not found');
    doctor.doctorStatus = req.body.status;
    await doctor.save();
    await notifyUser(doctor._id, { title: 'Doctor profile review', message: `Your doctor profile is now ${req.body.status}.`, type: 'System', email: true });
    res.json({ _id: doctor._id, doctorStatus: doctor.doctorStatus });
});

router.patch('/users/:id/active', validate(idParam, 'params'), validate(z.object({ isActive: z.boolean() })), async (req, res) => {
    if (String(req.user._id) === req.params.id) return res.status(400).json({ message: 'You cannot deactivate yourself' });
    const user = await User.findByIdAndUpdate(req.params.id, { isActive: req.body.isActive, ...(req.body.isActive ? {} : { $unset: { refreshTokenHash: 1 } }) }, { new: true }).select('email isActive role');
    if (!user) throw notFound('User not found');
    res.json(user);
});

export default router;
