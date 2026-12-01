import express from 'express';
import { addReview, getDoctorReviews } from '../controllers/reviewController.js';
import { protect } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { reviewSchema } from '../validators/misc.js';

const router = express.Router();
router.post('/', protect, validate(reviewSchema), addReview);
router.get('/:doctorId', getDoctorReviews);
export default router;
