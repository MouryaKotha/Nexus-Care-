import express from 'express';
import mongoose from 'mongoose';
import Family from '../models/Family.js';
import FamilyMember from '../models/FamilyMember.js';
import HealthTimeline from '../models/HealthTimeline.js';
import MedicalDocument from '../models/MedicalDocument.js';
import { calculateRisk } from '../services/riskEngine.js';
import { generateInsights } from '../services/insightEngine.js';
import { requireFamilyRole } from '../middleware/familyRBAC.js';
import { getFamilyRole } from '../services/familyAccess.js';
import seedFamilyData from '../services/seeder.js';
import { protect, admin } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { badRequest, forbidden, notFound } from '../utils/httpError.js';
import config from '../config/env.js';
import { createFamilySchema, memberSchema, memberUpdateSchema, documentSchema, timelineEventSchema } from '../validators/family.js';

const router = express.Router();
router.use(protect);

const ANY = ['Primary Guardian', 'Caregiver', 'Viewer', 'Emergency Contact'];
const MANAGERS = ['Primary Guardian'];
const CARERS = ['Primary Guardian', 'Caregiver'];

/** Families the signed-in user belongs to (owner or linked member). */
router.get('/mine', async (req, res) => {
    const memberships = await FamilyMember.find({ $or: [{ userId: req.user._id }, { email: req.user.email }] }).select('familyId role');
    const ids = [...new Set(memberships.map((m) => String(m.familyId)))];
    const families = await Family.find({ $or: [{ owner: req.user._id }, { _id: { $in: ids } }] }).lean();
    const roles = Object.fromEntries(memberships.map((m) => [String(m.familyId), m.role]));
    res.json(families.map((f) => ({ ...f, myRole: String(f.owner) === String(req.user._id) ? 'Primary Guardian' : roles[String(f._id)] })));
});

/** Create a family; the creator becomes its Primary Guardian. */
router.post('/', validate(createFamilySchema), async (req, res) => {
    const family = await Family.create({ name: req.body.name, owner: req.user._id, primaryGuardian: req.user.email });
    await FamilyMember.create({
        familyId: family._id, userId: req.user._id, email: req.user.email,
        name: `${req.user.firstName} ${req.user.lastName}`.trim(), relation: 'Self', role: 'Primary Guardian',
        healthProfile: { bloodGroup: req.user.bloodGroup },
    });
    res.status(201).json(family);
});

/** Development-only demo data owned by the requesting administrator. */
router.get('/seed', admin, async (req, res) => {
    if (config.isProd) throw forbidden('Demo seeding is disabled in production');
    await seedFamilyData(req.user);
    res.json({ message: 'Demo data seeded successfully.' });
});

/** Aggregated family dashboard. */
router.get('/dashboard/:familyId', requireFamilyRole(ANY, { from: 'family' }), async (req, res) => {
    const members = await FamilyMember.find({ familyId: req.params.familyId });
    const memberStats = await Promise.all(members.map(async (m) => {
        const risk = await calculateRisk(m._id);
        return { id: m._id, name: m.name, relation: m.relation, role: m.role, adherence: risk.adherence, riskLevel: risk.level, riskSummary: risk.summary };
    }));
    const memberIds = members.map((m) => m._id);
    const totalEscalations = await HealthTimeline.countDocuments({ memberId: { $in: memberIds }, eventType: 'Escalation' });
    const careInsights = (await Promise.all(members.map((m) => generateInsights(m._id)))).flat();
    res.json({
        familyId: req.params.familyId,
        name: req.family.name,
        myRole: req.familyRole,
        totalMembers: members.length,
        escalationSummary: totalEscalations,
        members: memberStats,
        careInsights,
    });
});

/** Add a member (Primary Guardian only). */
router.post('/member', validate(memberSchema), requireFamilyRole(MANAGERS, { from: 'family' }), async (req, res) => {
    const { familyId, ...fields } = req.body;
    const member = await FamilyMember.create({ familyId, ...fields });
    res.status(201).json(member);
});

router.get('/members/:familyId', requireFamilyRole(ANY, { from: 'family' }), async (req, res) => {
    const members = await FamilyMember.find({ familyId: req.params.familyId }).lean();
    // Viewers/emergency contacts get a reduced view without medical details
    res.json(CARERS.includes(req.familyRole) ? members : members.map(({ healthProfile, ...rest }) => rest));
});

router.patch('/member/:id', requireFamilyRole(MANAGERS), validate(memberUpdateSchema), async (req, res) => {
    Object.assign(req.member, req.body);
    await req.member.save();
    res.json(req.member);
});

router.delete('/member/:id', requireFamilyRole(MANAGERS), async (req, res) => {
    if (req.member.userId && String(req.member.userId) === String(req.family.owner)) throw badRequest('The family owner cannot be removed');
    await Promise.all([
        HealthTimeline.deleteMany({ memberId: req.member._id }),
        MedicalDocument.deleteMany({ memberId: req.member._id }),
        req.member.deleteOne(),
    ]);
    res.json({ message: 'Member removed' });
});

router.get('/:memberId/timeline', requireFamilyRole(['Primary Guardian', 'Caregiver', 'Viewer']), async (req, res) => {
    const timeline = await HealthTimeline.find({ memberId: req.params.memberId }).sort({ timestamp: -1 }).limit(50);
    res.json(timeline);
});

router.post('/:memberId/timeline', requireFamilyRole(CARERS), validate(timelineEventSchema), async (req, res) => {
    const entry = await HealthTimeline.create({ memberId: req.params.memberId, eventType: req.body.eventType, details: req.body.details });
    res.status(201).json(entry);
});

router.get('/member/:id/emergency-card', requireFamilyRole(['Primary Guardian', 'Caregiver', 'Emergency Contact']), async (req, res) => {
    res.json(req.member.healthProfile || {});
});

router.get('/member/:id/documents', requireFamilyRole(CARERS), async (req, res) => {
    res.json(await MedicalDocument.find({ memberId: req.params.id }).sort({ uploadDate: -1 }));
});

router.post('/member/:id/documents', requireFamilyRole(CARERS), validate(documentSchema), async (req, res) => {
    const doc = await MedicalDocument.create({ ...req.body, memberId: req.params.id, uploadedBy: String(req.user._id) });
    res.status(201).json(doc);
});

export default router;
