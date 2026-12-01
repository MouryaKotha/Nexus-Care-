import mongoose from 'mongoose';

const userSchema = new mongoose.Schema({
    firstName: { type: String, required: true, trim: true },
    lastName: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, trim: true, lowercase: true },
    password: { type: String, required: false }, // false for OAuth users
    role: { type: String, enum: ['patient', 'doctor', 'admin'], default: 'patient' },
    profilePic: { type: String, default: '' },
    avatar: { type: String, default: '' },
    phoneNumber: { type: String, default: '' },
    
    // Auth Extensions
    authProvider: { type: String, enum: ['local', 'google'], default: 'local' },
    profileCompletion: { type: Number, default: 0 },
    lastLogin: { type: Date },
    googleId: { type: String, index: true, sparse: true },
    isActive: { type: Boolean, default: true },
    emailVerified: { type: Boolean, default: false },
    // Only hashes of tokens are stored at rest
    refreshTokenHash: { type: String, select: false },
    emailVerificationTokenHash: { type: String, select: false },
    emailVerificationExpires: { type: Date, select: false },
    passwordResetTokenHash: { type: String, select: false },
    passwordResetExpires: { type: Date, select: false },
    deviceSessions: [{
        deviceId: String,
        lastActive: Date
    }],
    
    // Healthcare Specific
    gender: { type: String, enum: ['Male', 'Female', 'Other', 'Prefer not to say'] },
    dateOfBirth: { type: Date },
    bloodGroup: { type: String },
    
    // Doctor Specific Conditional Fields
    specialization: { type: String },
    hospital: { type: String },
    experienceYears: { type: Number },
    licenseNumber: { type: String },
    // pending -> approved/rejected by an administrator; only approved doctors are listed publicly
    doctorStatus: { type: String, enum: ['pending', 'approved', 'rejected'] },
    bio: { type: String, default: '', maxlength: 2000 },
    consultationFee: { type: Number, min: 0 },
    languages: [String],
    education: [String],
    availableDays: [{ type: String, enum: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] }],
    slotTimes: [String], // e.g. ['09:00 AM', '10:00 AM']
    location: { type: String, default: '' },
    acceptingPatients: { type: Boolean, default: true },
    services: [String],
    educationDetails: [{ degree: String, institution: String, year: String }],
    certifications: [String],
    awards: [{ title: String, description: String, year: String }],
    officeHours: [{ day: String, hours: String, closed: Boolean }],
    insuranceAccepted: [String],
    contactPhone: { type: String, default: '' }, // only shown if the doctor chooses to publish it
    rating: { type: Number, default: 0, min: 0, max: 5 },
    reviewCount: { type: Number, default: 0 }
}, { timestamps: true });

userSchema.index({ role: 1, doctorStatus: 1, specialization: 1 });

userSchema.methods.toSafeJSON = function toSafeJSON() {
    const o = this.toObject();
    delete o.password;
    delete o.refreshTokenHash;
    delete o.emailVerificationTokenHash;
    delete o.passwordResetTokenHash;
    delete o.deviceSessions;
    return o;
};

const User = mongoose.models.User || mongoose.model('User', userSchema);
export default User;
