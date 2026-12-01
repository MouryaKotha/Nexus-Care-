import express from 'express';
import { protect, authorize } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { idParam } from '../validators/common.js';
import * as v from '../validators/appointment.js';
import * as c from '../controllers/appointmentController.js';

const router = express.Router();
router.use(protect);

router.post('/book', validate(v.bookSchema), c.book);
router.get('/', validate(v.listSchema, 'query'), c.list);
router.get('/doctor/dashboard', authorize('doctor'), c.doctorDashboard);
router.get('/:id', validate(idParam, 'params'), c.getOne);
router.patch('/:id/cancel', validate(idParam, 'params'), validate(v.reasonSchema), c.cancel);
router.patch('/:id/reschedule', validate(idParam, 'params'), validate(v.rescheduleSchema), c.reschedule);
router.patch('/:id/confirm', authorize('doctor', 'admin'), validate(idParam, 'params'), c.confirm);
router.patch('/:id/reject', authorize('doctor', 'admin'), validate(idParam, 'params'), validate(v.reasonSchema), c.reject);
router.patch('/:id/complete', authorize('doctor', 'admin'), validate(idParam, 'params'), c.complete);

export default router;
