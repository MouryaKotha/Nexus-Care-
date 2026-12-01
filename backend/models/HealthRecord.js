import mongoose from 'mongoose';

export const RECORD_TYPES = ['Lab Report', 'Prescription', 'Scan', 'Vaccination', 'Discharge Summary', 'Other'];

const healthRecordSchema = new mongoose.Schema({
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 150 },
    date: { type: Date, default: Date.now },
    type: { type: String, enum: RECORD_TYPES, default: 'Other' },
    doctor: { type: String, trim: true, maxlength: 120 },
    hospital: { type: String, trim: true, maxlength: 150 },
    diagnosis: { type: String, trim: true, maxlength: 2000 },
    observations: [{ type: String, trim: true, maxlength: 500 }],
    prescriptions: [{ type: String, trim: true, maxlength: 300 }],
    nextVisit: { type: String, trim: true, maxlength: 100 },
    // Attached file (optional). Bytes live in HealthRecordFile so list queries stay light.
    file: { name: String, mime: String, size: Number },
}, { timestamps: true });

const fileSchema = new mongoose.Schema({
    record: { type: mongoose.Schema.Types.ObjectId, ref: 'HealthRecord', required: true, unique: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    data: { type: Buffer, required: true },
});

export const HealthRecord = mongoose.models.HealthRecord || mongoose.model('HealthRecord', healthRecordSchema);
export const HealthRecordFile = mongoose.models.HealthRecordFile || mongoose.model('HealthRecordFile', fileSchema);
