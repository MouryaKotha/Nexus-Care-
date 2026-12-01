import Product from '../models/Product.js';
import Prescription from '../models/Prescription.js';
import Order from '../models/Order.js';
import User from '../models/User.js';
import { badRequest, notFound } from '../utils/httpError.js';
import { notifyUser } from '../services/notificationService.js';
import { recordActivity } from '../services/activityService.js';

export const getProducts = async (req, res) => {
    res.json(await Product.find({}).limit(1000));
};

export const getMyPrescriptions = async (req, res) => {
    const filter = req.user.role === 'doctor' ? { $or: [{ user: req.user._id }, { doctor: req.user._id }] } : { user: req.user._id };
    res.json(await Prescription.find(filter).sort({ date: -1 }).limit(200));
};

// Doctors/admins issue prescriptions to patients. Patients cannot write their own.
export const createPrescription = async (req, res) => {
    const patient = await User.findOne({ email: req.body.patientEmail, role: 'patient' }).select('_id');
    if (!patient) throw notFound('No patient found with that email');
    const rx = await Prescription.create({
        user: patient._id,
        doctor: req.user._id,
        doctorName: `Dr. ${req.user.firstName} ${req.user.lastName}`.replace('Dr. Dr.', 'Dr.'),
        medicines: req.body.medicines,
        notes: req.body.notes,
    });
    await notifyUser(patient._id, { title: 'New prescription', message: `${rx.doctorName} issued a prescription.`, type: 'Prescription' });
    res.status(201).json(rx);
};

// Prices are ALWAYS recalculated on the server from the product catalogue.
export const placeOrder = async (req, res) => {
    const wanted = new Map();
    for (const item of req.body.items) {
        const id = String(item.productId || item._id);
        wanted.set(id, Math.min(20, (wanted.get(id) || 0) + item.quantity));
    }
    const products = await Product.find({ _id: { $in: [...wanted.keys()] } });
    if (products.length !== wanted.size) throw badRequest('One or more products no longer exist');

    const items = products.map((p) => {
        if (p.inStock === false) throw badRequest(`${p.name} is out of stock`);
        return { product: p._id, name: p.name, price: p.price, quantity: wanted.get(String(p._id)) };
    });
    const totalPrice = Math.round(items.reduce((sum, i) => sum + i.price * i.quantity, 0) * 100) / 100;

    const order = await Order.create({ user: req.user._id, items, totalPrice });
    await notifyUser(req.user._id, { title: 'Order placed', message: `Your order of ${items.length} item(s) totalling ₹${totalPrice} was placed.`, type: 'System' });
    await recordActivity(req.user._id, 'Pharmacy order', `${items.length} item(s), total ₹${totalPrice}`);
    res.status(201).json(order);
};

export const getMyOrders = async (req, res) => {
    res.json(await Order.find({ user: req.user._id }).sort({ orderDate: -1 }).limit(200));
};
