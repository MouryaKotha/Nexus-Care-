import Donor from '../models/Donor.js';
import BloodRequest from '../models/BloodRequest.js';
import BloodStock from '../models/BloodStock.js';
import { escapeRegex } from '../validators/common.js';
import { badRequest, forbidden, notFound } from '../utils/httpError.js';

// Key: recipient blood type -> compatible donor blood types
export const compatibilityMap = {
    'A+': ['A+', 'A-', 'O+', 'O-'],
    'A-': ['A-', 'O-'],
    'B+': ['B+', 'B-', 'O+', 'O-'],
    'B-': ['B-', 'O-'],
    'AB+': ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'],
    'AB-': ['A-', 'B-', 'AB-', 'O-'],
    'O+': ['O+', 'O-'],
    'O-': ['O-'],
};

const MIN_DAYS_BETWEEN_DONATIONS = 90;
export const isEligible = (donor, now = Date.now()) =>
    donor.available !== false && (!donor.lastDonationDate || (now - new Date(donor.lastDonationDate).getTime()) / 86400000 >= MIN_DAYS_BETWEEN_DONATIONS);

export const registerDonor = async (req, res) => {
    if (req.body.lastDonationDate && !isEligible({ lastDonationDate: req.body.lastDonationDate })) {
        throw badRequest(`Donors must wait ${MIN_DAYS_BETWEEN_DONATIONS} days between donations`);
    }
    const donor = await Donor.create({ ...req.body, registeredBy: req.user._id });
    res.status(201).json({ success: true, data: donor });
};

// All currently eligible donors (contact details: authenticated users only)
export const listDonors = async (req, res) => {
    const donors = await Donor.find({ available: true }).select('-registeredBy').sort({ createdAt: -1 }).limit(200);
    res.json({ success: true, data: donors.filter((d) => isEligible(d)) });
};

export const myDonorProfiles = async (req, res) => {
    res.json({ success: true, data: await Donor.find({ registeredBy: req.user._id }) });
};

export const updateDonor = async (req, res) => {
    const donor = await Donor.findById(req.params.id);
    if (!donor) throw notFound('Donor not found');
    if (String(donor.registeredBy) !== String(req.user._id) && req.user.role !== 'admin') throw forbidden('You can only edit your own donor profile');
    Object.assign(donor, req.body);
    await donor.save();
    res.json({ success: true, data: donor });
};

export const deleteDonor = async (req, res) => {
    const donor = await Donor.findById(req.params.id);
    if (!donor) throw notFound('Donor not found');
    if (String(donor.registeredBy) !== String(req.user._id) && req.user.role !== 'admin') throw forbidden('You can only delete your own donor profile');
    await donor.deleteOne();
    res.json({ success: true });
};

export const createBloodRequest = async (req, res) => {
    const bloodRequest = await BloodRequest.create({ ...req.body, requestedBy: req.user._id });
    res.status(201).json({ success: true, data: bloodRequest });
};

export const listBloodRequests = async (req, res) => {
    const filter = { status: 'Open' };
    res.json({ success: true, data: await BloodRequest.find(filter).sort({ createdAt: -1 }).limit(100) });
};

export const updateBloodStock = async (req, res) => {
    const { hospitalName, location, bloodGroup, unitsAvailable } = req.body;
    const stock = await BloodStock.findOneAndUpdate(
        { hospitalName, location, bloodGroup },
        { $set: { unitsAvailable } },
        { upsert: true, new: true, runValidators: true },
    );
    res.status(200).json({ success: true, data: stock });
};

export const getBloodStock = async (req, res) => {
    res.status(200).json({ success: true, data: await BloodStock.find().limit(500) });
};

// Match donors (contact details are only returned to authenticated users)
export const matchDonors = async (req, res) => {
    const { bloodGroup, location } = req.params;
    const compatibleGroups = compatibilityMap[bloodGroup] || [bloodGroup];
    const donors = await Donor.find({
        bloodGroup: { $in: compatibleGroups },
        location: { $regex: escapeRegex(location), $options: 'i' },
        available: true,
    }).select('-registeredBy').limit(100);
    res.status(200).json({ success: true, data: donors.filter((d) => isEligible(d)) });
};
