import express from 'express';
import { escalateMedicine } from '../controllers/consultationController.js';
import { bookConsultationHandler } from '../controllers/bookConsultation.js';
import { protect } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { escalateSchema, bookConsultationSchema } from '../validators/misc.js';

const router = express.Router();
router.use(protect);
router.post('/escalate', validate(escalateSchema), escalateMedicine);
router.post('/book-consultation', validate(bookConsultationSchema), bookConsultationHandler);
export default router;
