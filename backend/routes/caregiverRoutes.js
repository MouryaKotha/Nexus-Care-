import express from 'express';
import HealthTimeline from '../models/HealthTimeline.js';
import { protect } from '../middleware/auth.js';
import { requireFamilyRole } from '../middleware/familyRBAC.js';
import { calculateRisk } from '../services/riskEngine.js';
import { generateInsights } from '../services/insightEngine.js';

const router = express.Router();
router.use(protect);

/** Adherence report computed from the member's real timeline (Primary Guardian / Caregiver only). */
router.get('/report/:memberId', requireFamilyRole(['Primary Guardian', 'Caregiver']), async (req, res) => {
    const since = new Date(Date.now() - 30 * 24 * 3600 * 1000);
    const logs = await HealthTimeline.find({
        memberId: req.params.memberId, timestamp: { $gte: since },
        eventType: { $in: ['ReminderTaken', 'ReminderMissed', 'ReminderSnoozed', 'Escalation'] },
    }).sort({ timestamp: -1 }).limit(200);

    const count = (t) => logs.filter((l) => l.eventType === t).length;
    const taken = count('ReminderTaken');
    const missed = count('ReminderMissed');

    // current streak of consecutive taken doses (most recent first)
    let streak = 0;
    for (const l of logs.filter((x) => ['ReminderTaken', 'ReminderMissed'].includes(x.eventType))) {
        if (l.eventType === 'ReminderTaken') streak += 1; else break;
    }
    const risk = await calculateRisk(req.params.memberId);

    res.json({
        memberId: req.params.memberId,
        generatedAt: new Date().toISOString(),
        periodDays: 30,
        summary: {
            adherenceRate: taken + missed ? Math.round((taken / (taken + missed)) * 100) : null,
            takenDoses: taken, missedDoses: missed, snoozedDoses: count('ReminderSnoozed'),
            escalationEvents: count('Escalation'), streak, riskLevel: risk.level,
        },
        logs: logs.slice(0, 50).map((l) => ({ medicine: l.details?.medicine, action: l.eventType, time: l.timestamp })),
        optimizationSuggestions: await generateInsights(req.params.memberId),
    });
});

export default router;
