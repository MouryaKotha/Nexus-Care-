import logger from '../utils/logger.js';
import Family from '../models/Family.js';
import FamilyMember from '../models/FamilyMember.js';
import HealthTimeline from '../models/HealthTimeline.js';

const seedFamilyData = async (owner) => {
    try {
        // Clear existing demo data (safely)
        const old = await Family.find({ name: "Demo Family", owner: owner._id }).select('_id');
        await FamilyMember.deleteMany({ familyId: { $in: old.map(f => f._id) } });
        await Family.deleteMany({ _id: { $in: old.map(f => f._id) } });

        const rootFamily = new Family({
            name: "Demo Family",
            owner: owner._id,
            primaryGuardian: owner.email
        });
        await rootFamily.save();

        const members = [
            {
                familyId: rootFamily._id,
                name: "Alex",
                age: 24,
                relation: "Primary",
                role: "Primary Guardian",
                healthProfile: { bloodGroup: "O+", allergies: ["None"], conditions: ["Fit"], medications: ["Multivitamins"] }
            },
            {
                familyId: rootFamily._id,
                name: "Sam Parent",
                age: 62,
                relation: "Parent",
                role: "Caregiver",
                healthProfile: { bloodGroup: "B+", allergies: ["Penicillin"], conditions: ["Hypertension"], medications: ["Lisinopril"] }
            },
            {
                familyId: rootFamily._id,
                name: "Leo Child",
                age: 6,
                relation: "Child",
                role: "Viewer",
                healthProfile: { bloodGroup: "O+", allergies: ["Peanuts"], conditions: ["Asthma"], medications: ["Inhaler"] }
            }
        ];

        const savedMembers = await FamilyMember.insertMany(members);

        // Seed some timeline events
        const timelineEvents = [
            { memberId: savedMembers[1]._id, eventType: 'ReminderTaken', details: { medicine: 'Lisinopril' }, timestamp: new Date(Date.now() - 1000 * 60 * 60 * 2) },
            { memberId: savedMembers[1]._id, eventType: 'ReminderMissed', details: { medicine: 'Lisinopril' }, timestamp: new Date(Date.now() - 1000 * 60 * 60 * 24) },
            { memberId: savedMembers[1]._id, eventType: 'SymptomReport', details: { symptoms: 'Slight headache' }, timestamp: new Date(Date.now() - 1000 * 60 * 60 * 5) },
            { memberId: savedMembers[0]._id, eventType: 'Appointment', details: { type: 'General Checkup', status: 'Completed' }, timestamp: new Date(Date.now() - 1000 * 60 * 60 * 48) }
        ];

        await HealthTimeline.insertMany(timelineEvents);

        logger.info("[Seeder] Demo family data seeded");
    } catch (err) {
        logger.error({ msg: err.message }, "[Seeder] Error seeding data"); throw err;
    }
};

export default seedFamilyData;
