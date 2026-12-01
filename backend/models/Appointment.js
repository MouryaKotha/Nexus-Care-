import mongoose from 'mongoose';

export const APPOINTMENT_STATUSES = ['pending', 'confirmed', 'cancelled', 'completed', 'rejected'];

const appointmentSchema = new mongoose.Schema({
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true }, // The patient
    doctorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true }, // Set when the doctor is a registered doctor account
    name: { type: String, required: true, trim: true, maxlength: 120 },
    email: { type: String, required: true, trim: true, lowercase: true },
    doctor: { type: String, required: true, trim: true, maxlength: 120 }, // Display name
    date: { type: String, required: true }, // YYYY-MM-DD
    time: { type: String, required: true, trim: true, maxlength: 20 },
    mode: { type: String, enum: ['in-person', 'google-meet', 'skype', 'audio'], default: 'in-person' },
    symptoms: { type: String, trim: true, maxlength: 2000 },
    status: { type: String, enum: APPOINTMENT_STATUSES, default: 'pending', index: true },
    statusReason: { type: String, trim: true, maxlength: 500 },
    statusChangedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    statusChangedAt: { type: Date },
}, { timestamps: true });

// A registered doctor cannot be double-booked for the same slot while the booking is active.
appointmentSchema.index(
    { doctorId: 1, date: 1, time: 1 },
    { unique: true, partialFilterExpression: { doctorId: { $type: 'objectId' }, status: { $in: ['pending', 'confirmed'] } } },
);

const Appointment = mongoose.models.Appointment || mongoose.model('Appointment', appointmentSchema);
export default Appointment;
