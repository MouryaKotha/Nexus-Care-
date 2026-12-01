import mongoose from 'mongoose';
import Review from '../models/Review.js';
import User from '../models/User.js';
import { recordActivity } from '../services/activityService.js';

const refreshDoctorRating = async (doctorId) => {
    if (!mongoose.isValidObjectId(doctorId)) return;
    const ratings = await Review.find({ doctorId: String(doctorId) }).select('rating').lean();
    const n = ratings.length;
    const avg = n ? ratings.reduce((sum, r) => sum + r.rating, 0) / n : 0;
    await User.updateOne({ _id: doctorId, role: 'doctor' }, { rating: Math.round(avg * 10) / 10, reviewCount: n });
};

// POST /api/reviews
const addReview = async (req, res) => {
    const { doctorId, doctorName, rating, comment } = req.body;
    const review = await Review.create({
        user: req.user._id,
        userName: `${req.user.firstName} ${req.user.lastName}`.trim(),
        doctorId, doctorName, rating, comment,
    });
    await refreshDoctorRating(doctorId);
    await recordActivity(req.user._id, 'Review submitted', `${rating}★ for ${doctorName}`);
    res.status(201).json(review);
};

// GET /api/reviews/:doctorId
const getDoctorReviews = async (req, res) => {
    const reviews = await Review.find({ doctorId: String(req.params.doctorId).slice(0, 60) }).select('-user').sort({ createdAt: -1 }).limit(200);
    res.json(reviews);
};

export { addReview, getDoctorReviews };
