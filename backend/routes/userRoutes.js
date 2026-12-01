import express from 'express';
import { getUserActivity, getUserStats, logActivity } from '../controllers/userController.js';
import { protect } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { activitySchema } from '../validators/misc.js';

const router = express.Router();
router.use(protect);
router.get('/activity', getUserActivity);
router.get('/stats', getUserStats);
router.post('/activity', validate(activitySchema), logActivity);
export default router;
