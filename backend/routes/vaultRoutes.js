import express from 'express';
import { z } from 'zod';
import { HealthRecord, HealthRecordFile, RECORD_TYPES } from '../models/HealthRecord.js';
import aiClient from '../ai/gemini/geminiConfig.js';
import { asData, SAFETY_PREAMBLE, languageName } from '../ai/promptSafety.js';
import { protect } from '../middleware/auth.js';
import { aiLimiter } from '../middleware/rateLimiters.js';
import { validate } from '../middleware/validate.js';
import { idParam, text, optionalText, langCode } from '../validators/common.js';
import { badRequest, notFound } from '../utils/httpError.js';

const router = express.Router();
router.use(protect);

const MAX_FILE_BYTES = 5 * 1024 * 1024;
// Allowed uploads, verified by file signature (not by the client-supplied name/type)
const SIGNATURES = [
    { mime: 'application/pdf', ext: 'PDF', test: (b) => b.subarray(0, 5).toString('latin1') === '%PDF-' },
    { mime: 'image/png', ext: 'PNG', test: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
    { mime: 'image/jpeg', ext: 'JPG', test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
];

const recordSchema = z.object({
    title: text(150),
    date: z.coerce.date().max(new Date(Date.now() + 86400000)).optional(),
    type: z.enum(RECORD_TYPES).default('Other'),
    doctor: optionalText(120),
    hospital: optionalText(150),
    diagnosis: optionalText(2000),
    observations: z.array(text(500)).max(30).optional(),
    prescriptions: z.array(text(300)).max(30).optional(),
    nextVisit: optionalText(100),
});

const own = async (req) => {
    const rec = await HealthRecord.findOne({ _id: req.params.id, user: req.user._id });
    if (!rec) throw notFound('Record not found');
    return rec;
};

router.get('/', async (req, res) => {
    res.json(await HealthRecord.find({ user: req.user._id }).sort({ date: -1 }).limit(500));
});

router.post('/', validate(recordSchema), async (req, res) => {
    res.status(201).json(await HealthRecord.create({ ...req.body, user: req.user._id }));
});

router.get('/:id', validate(idParam, 'params'), async (req, res) => res.json(await own(req)));

router.patch('/:id', validate(idParam, 'params'), validate(recordSchema.partial().strict()), async (req, res) => {
    const rec = await own(req);
    Object.assign(rec, req.body);
    await rec.save();
    res.json(rec);
});

router.delete('/:id', validate(idParam, 'params'), async (req, res) => {
    const rec = await own(req);
    await Promise.all([HealthRecordFile.deleteOne({ record: rec._id }), rec.deleteOne()]);
    res.json({ message: 'Record deleted' });
});

// Raw file upload: PUT /api/vault/:id/file?name=report.pdf  (body = file bytes)
router.put('/:id/file', validate(idParam, 'params'),
    express.raw({ type: () => true, limit: MAX_FILE_BYTES }),
    async (req, res) => {
        const rec = await own(req);
        const buf = req.body;
        if (!Buffer.isBuffer(buf) || buf.length === 0) throw badRequest('Empty file');
        const sig = SIGNATURES.find((s) => s.test(buf));
        if (!sig) throw badRequest('Only PDF, PNG and JPEG files are allowed');
        const name = String(req.query.name || `record.${sig.ext.toLowerCase()}`).replace(/[^\w.\- ]/g, '_').slice(0, 120);
        await HealthRecordFile.findOneAndUpdate({ record: rec._id }, { user: req.user._id, data: buf }, { upsert: true });
        rec.file = { name, mime: sig.mime, size: buf.length };
        await rec.save();
        res.json(rec);
    });

router.get('/:id/file', validate(idParam, 'params'), async (req, res) => {
    const rec = await own(req);
    const file = await HealthRecordFile.findOne({ record: rec._id, user: req.user._id });
    if (!file || !rec.file) throw notFound('No file attached');
    res.set({
        'Content-Type': rec.file.mime,
        'Content-Disposition': `attachment; filename="${rec.file.name.replace(/"/g, '')}"`,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'private, no-store',
    });
    res.send(file.data);
});

// AI plain-language summary of the record's text fields (never sends the attached file)
router.post('/:id/summary', aiLimiter, validate(idParam, 'params'), validate(z.object({ lang: langCode })), async (req, res) => {
    const rec = await own(req);
    const lang = languageName(req.body.lang);
    const body = [
        `Title: ${rec.title}`, `Type: ${rec.type}`, rec.doctor && `Doctor: ${rec.doctor}`, rec.hospital && `Hospital: ${rec.hospital}`,
        rec.diagnosis && `Diagnosis: ${rec.diagnosis}`, rec.observations?.length && `Observations: ${rec.observations.join('; ')}`,
        rec.prescriptions?.length && `Prescriptions: ${rec.prescriptions.join('; ')}`, rec.nextVisit && `Next visit: ${rec.nextVisit}`,
    ].filter(Boolean).join('\n');
    const summary = await aiClient.generateText(`You summarise a patient's medical record in plain language.
${SAFETY_PREAMBLE}
Write in ${lang}. Use only the facts below; do not invent findings or drug interactions. Give: a 2-3 sentence summary, then "Suggested follow-up" in one line. Under 200 words.
Record:\n${asData(body, 4000)}`);
    res.json({ summary });
});

export default router;
