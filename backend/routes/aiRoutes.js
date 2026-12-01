import express from 'express';
import { symptomCheck, mediTranslate, mentorAI } from '../controllers/aiController.js';
import { protect } from '../middleware/auth.js';
import { aiLimiter } from '../middleware/rateLimiters.js';
import { validate } from '../middleware/validate.js';
import { symptomSchema, mentorSchema, translateSchema } from '../validators/ai.js';

const router = express.Router();

router.use(protect, aiLimiter);
router.post('/symptom-check', validate(symptomSchema), symptomCheck);
router.post('/mentor', validate(mentorSchema), mentorAI);
router.post('/meditranslate', validate(translateSchema), mediTranslate);

export default router;
