import express from 'express';
import { validate } from '../middleware/validate.js';
import * as c from '../controllers/doctorController.js';

const router = express.Router();
router.get('/', validate(c.listQuery, 'query'), c.listDoctors);
router.get('/:id', validate(c.doctorIdParam, 'params'), c.getDoctor);
router.get('/:id/slots', validate(c.doctorIdParam, 'params'), validate(c.slotsQuery, 'query'), c.getSlots);
export default router;
