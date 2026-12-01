import mongoose from 'mongoose';
import User from '../models/User.js';

export const PUBLIC_DOCTOR_FIELDS = 'firstName lastName specialization hospital location experienceYears bio consultationFee languages education educationDetails certifications awards officeHours insuranceAccepted services availableDays slotTimes rating reviewCount avatar profilePic gender acceptingPatients contactPhone';

export const displayName = (d) => `Dr. ${d.firstName} ${d.lastName}`.replace('Dr. Dr.', 'Dr.');

/** Public shape - emits both the new field names and the shape the existing frontend pages already use. */
export const publicDoctor = (d) => ({
    _id: d._id,
    id: String(d._id),
    name: displayName(d),
    firstName: d.firstName,
    lastName: d.lastName,
    specialty: d.specialization,
    specialization: d.specialization,
    hospital: d.hospital,
    location: d.location || d.hospital || '',
    experience: d.experienceYears,
    experienceYears: d.experienceYears,
    bio: d.bio,
    consultationFee: d.consultationFee,
    languages: d.languages || [],
    education: Array.isArray(d.education) ? d.education[0] || '' : d.education || '',
    education_details: d.educationDetails || [],
    certifications: d.certifications || [],
    awards: d.awards || [],
    services: d.services || [],
    office_hours: d.officeHours || [],
    insurance_accepted: d.insuranceAccepted || [],
    availableDays: d.availableDays || [],
    slotTimes: d.slotTimes || [],
    availability: d.acceptingPatients === false ? 'unavailable' : 'available',
    phone: d.contactPhone || '',
    rating: d.rating || 0,
    reviewCount: d.reviewCount || 0,
    image: d.avatar || d.profilePic || '',
    avatar: d.avatar || d.profilePic || '',
});

export const findApprovedDoctor = async (id) => {
    if (!mongoose.isValidObjectId(id)) return null;
    return User.findOne({ _id: id, role: 'doctor', doctorStatus: 'approved', isActive: { $ne: false } }).select(PUBLIC_DOCTOR_FIELDS);
};
