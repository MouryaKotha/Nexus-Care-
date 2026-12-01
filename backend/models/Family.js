import mongoose from 'mongoose';

const familySchema = new mongoose.Schema({
    name: { type: String, required: true },
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    primaryGuardian: { type: String }, // Owner e-mail (display only)
    createdAt: { type: Date, default: Date.now }
});

const Family = mongoose.models.Family || mongoose.model('Family', familySchema);
export default Family;
