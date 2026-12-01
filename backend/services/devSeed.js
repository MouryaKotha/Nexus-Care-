import bcrypt from 'bcryptjs';
import User from '../models/User.js';
import Product from '../models/Product.js';
import sampleDoctors from '../data/sampleDoctors.js';
import products from '../data/products.js';
import logger from '../utils/logger.js';

const DEFAULT_SLOTS = ['09:00 AM', '10:00 AM', '11:00 AM', '02:00 PM', '03:00 PM', '04:00 PM'];

/** Idempotently inserts the demo doctor catalogue as APPROVED doctor accounts (random unusable passwords). */
export const seedDoctors = async () => {
    const hash = await bcrypt.hash(`${Math.random()}${Date.now()}`, 10);
    let created = 0;
    for (const d of sampleDoctors) {
        const email = `${d.firstName}.${d.lastName}`.toLowerCase().replace(/[^a-z.]/g, '') + '@doctors.nexuscare.local';
        if (await User.exists({ email })) continue;
        await User.create({
            firstName: d.firstName, lastName: d.lastName, email, password: hash, role: 'doctor', authProvider: 'local',
            emailVerified: true, doctorStatus: 'approved', licenseNumber: 'DEMO-0000',
            specialization: d.specialty, hospital: d.location, location: d.location, experienceYears: d.experience,
            bio: d.bio, languages: d.languages, education: [d.education], services: d.services,
            educationDetails: d.education_details, certifications: d.certifications, awards: d.awards,
            officeHours: d.office_hours, insuranceAccepted: d.insurance_accepted, avatar: d.image,
            acceptingPatients: d.availability !== 'unavailable', consultationFee: 500 + d.experience * 20,
            rating: d.rating, reviewCount: d.reviewCount, availableDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'], slotTimes: DEFAULT_SLOTS,
        });
        created += 1;
    }
    return created;
};

export const seedProducts = async ({ replace = false } = {}) => {
    if (replace) await Product.deleteMany({});
    else if (await Product.estimatedDocumentCount() > 0) return 0;
    await Product.insertMany(products);
    return products.length;
};

/** DEVELOPMENT ONLY: demo patient + catalogue data. Never call in production. */
export const seedDevData = async () => {
    const hash = await bcrypt.hash('Password123', 10);
    if (!(await User.exists({ email: 'demo@nexuscare.com' }))) {
        await User.create({ firstName: 'Demo', lastName: 'Patient', email: 'demo@nexuscare.com', password: hash, role: 'patient', authProvider: 'local', emailVerified: true });
    }
    const docs = await seedDoctors();
    const prods = await seedProducts();
    logger.info({ docs, prods }, 'Development demo data ready (patient: demo@nexuscare.com / Password123)');
};
