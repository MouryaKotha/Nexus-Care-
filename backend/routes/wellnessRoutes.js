import express from 'express';
import { createLog, getLogs } from '../controllers/wellnessController.js';
import { protect } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { wellnessSchema } from '../validators/misc.js';

const router = express.Router();
router.post('/log', protect, validate(wellnessSchema), createLog);
router.get('/logs', protect, getLogs);
export default router;
