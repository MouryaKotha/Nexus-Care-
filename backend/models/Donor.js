import mongoose from 'mongoose';

const donorSchema = new mongoose.Schema({
    name: { type: String, required: true },
    age: { type: Number, required: true },
    gender: { type: String, required: true },
    bloodGroup: { type: String, required: true },
    phone: { type: String, required: true },
    location: { type: String, required: true },
    lastDonationDate: { type: Date },
    available: { type: Boolean, default: true },
    registeredBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true }
}, { timestamps: true });

const Donor = mongoose.model('Donor', donorSchema);
export default Donor;
