import Activity from '../models/Activity.js';

// GET /api/users/activity
const getUserActivity = async (req, res) => {
    res.json(await Activity.find({ user: req.user._id }).sort({ createdAt: -1 }).limit(20));
};

const isoWeek = (d) => {
    const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
    t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7));
    const yearStart = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
    return { year: t.getUTCFullYear(), week: Math.ceil(((t - yearStart) / 86400000 + 1) / 7) };
};

// GET /api/users/stats - weekly activity score computed from the user's REAL activity of the last 4 weeks
const getUserStats = async (req, res) => {
    const since = new Date(Date.now() - 28 * 86400000);
    const acts = await Activity.find({ user: req.user._id, createdAt: { $gte: since } }).select('createdAt').lean();
    const buckets = new Map();
    for (let i = 3; i >= 0; i--) {
        const { year, week } = isoWeek(new Date(Date.now() - i * 7 * 86400000));
        buckets.set(`${year}-${week}`, { week, year, activityCount: 0 });
    }
    for (const a of acts) {
        const { year, week } = isoWeek(new Date(a.createdAt));
        const b = buckets.get(`${year}-${week}`);
        if (b) b.activityCount += 1;
    }
    res.json([...buckets.values()].map((b) => ({ ...b, activityScore: Math.min(100, b.activityCount * 10) })));
};

// POST /api/users/activity
const logActivity = async (req, res) => {
    const activity = await Activity.create({ user: req.user._id, action: req.body.action, description: req.body.description });
    res.status(201).json(activity);
};

export { getUserActivity, getUserStats, logActivity };
