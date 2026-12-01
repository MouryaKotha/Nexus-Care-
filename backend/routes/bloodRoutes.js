import express from 'express';
import * as c from '../controllers/bloodController.js';
import { protect, authorize } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { idParam } from '../validators/common.js';
import { donorSchema, donorUpdateSchema, bloodRequestSchema, bloodStockSchema, matchParams } from '../validators/misc.js';

const router = express.Router();

router.get('/stock', c.getBloodStock); // public information
router.use(protect);
router.post('/donor', validate(donorSchema), c.registerDonor);
router.get('/donors', c.listDonors);
router.get('/donor/mine', c.myDonorProfiles);
router.patch('/donor/:id', validate(idParam, 'params'), validate(donorUpdateSchema), c.updateDonor);
router.delete('/donor/:id', validate(idParam, 'params'), c.deleteDonor);
router.post('/request', validate(bloodRequestSchema), c.createBloodRequest);
router.get('/requests', c.listBloodRequests);
router.post('/stock', authorize('doctor', 'admin'), validate(bloodStockSchema), c.updateBloodStock);
router.get('/match/:bloodGroup/:location', validate(matchParams, 'params'), c.matchDonors);

export default router;
