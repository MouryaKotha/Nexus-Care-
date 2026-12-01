import express from 'express';
import { getProducts, getMyPrescriptions, createPrescription, placeOrder, getMyOrders } from '../controllers/pharmacyController.js';
import { protect, authorize } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { orderSchema, prescriptionSchema } from '../validators/misc.js';

const router = express.Router();
router.get('/products', getProducts);
router.get('/prescriptions', protect, getMyPrescriptions);
router.post('/prescriptions', protect, authorize('doctor', 'admin'), validate(prescriptionSchema), createPrescription);
router.post('/orders', protect, validate(orderSchema), placeOrder);
router.get('/orders', protect, getMyOrders);
export default router;
