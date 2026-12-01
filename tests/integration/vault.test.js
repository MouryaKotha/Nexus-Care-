import { describe, it, mock, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { useIntegrationSuite } from '../helpers/suite.js';
import { createUser } from '../helpers/api.js';
import aiClient from '../../backend/ai/gemini/geminiConfig.js';

const s = useIntegrationSuite();
const t = (name, fn) => it(name, async (ctx) => { if (s.skip) return ctx.skip(s.skip); await fn(ctx); });
afterEach(() => mock.restoreAll());

const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\n');
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(16)]);

describe('health vault', () => {
    t('records are private to their owner', async () => {
        const a = await createUser(s.api), b = await createUser(s.api);
        const rec = (await s.api.post('/api/vault').set(a.auth).send({ title: 'CBC', type: 'Lab Report', diagnosis: 'Normal' })).body;
        assert.equal((await s.api.get('/api/vault').set(a.auth)).body.length, 1);
        assert.equal((await s.api.get('/api/vault').set(b.auth)).body.length, 0);
        for (const [m, p] of [['get', `/api/vault/${rec._id}`], ['patch', `/api/vault/${rec._id}`], ['delete', `/api/vault/${rec._id}`], ['get', `/api/vault/${rec._id}/file`], ['post', `/api/vault/${rec._id}/summary`]]) {
            assert.equal((await s.api[m](p).set(b.auth).send({})).status, 404, `${m} ${p}`);
        }
        assert.equal((await s.api.get('/api/vault')).status, 401);
    });
    t('validates fields and strips tags', async () => {
        const a = await createUser(s.api);
        assert.equal((await s.api.post('/api/vault').set(a.auth).send({ title: '' })).status, 400);
        assert.equal((await s.api.post('/api/vault').set(a.auth).send({ title: 'x', type: 'Bogus' })).status, 400);
        const r = await s.api.post('/api/vault').set(a.auth).send({ title: 'Hi <img src=x onerror=alert(1)>', user: '507f1f77bcf86cd799439011' });
        assert.equal(r.body.title, 'Hi');
        assert.equal(r.body.user, String(a.user._id));
    });
    t('file upload: signature-checked, size-limited, owner-only download', async () => {
        const a = await createUser(s.api), b = await createUser(s.api);
        const id = (await s.api.post('/api/vault').set(a.auth).send({ title: 'Scan' })).body._id;
        const bad = await s.api.put(`/api/vault/${id}/file?name=evil.pdf`).set(a.auth).set('Content-Type', 'application/pdf').send(Buffer.from('<script>alert(1)</script>'));
        assert.equal(bad.status, 400);
        const ok = await s.api.put(`/api/vault/${id}/file?name=../../report.pdf`).set(a.auth).set('Content-Type', 'application/octet-stream').send(PDF);
        assert.equal(ok.status, 200);
        assert.equal(ok.body.file.mime, 'application/pdf');
        assert.doesNotMatch(ok.body.file.name, /\.\.\//);
        const dl = await s.api.get(`/api/vault/${id}/file`).set(a.auth).buffer(true).parse((res, cb) => { const c = []; res.on('data', (d) => c.push(d)); res.on('end', () => cb(null, Buffer.concat(c))); });
        assert.equal(dl.status, 200);
        assert.deepEqual(dl.body, PDF);
        assert.match(dl.headers['content-disposition'], /^attachment/);
        assert.equal(dl.headers['x-content-type-options'], 'nosniff');
        assert.equal((await s.api.get(`/api/vault/${id}/file`).set(b.auth)).status, 404);
        const png = await s.api.put(`/api/vault/${id}/file`).set(a.auth).set('Content-Type', 'image/png').send(PNG);
        assert.equal(png.body.file.mime, 'image/png');
        const big = await s.api.put(`/api/vault/${id}/file`).set(a.auth).set('Content-Type', 'application/pdf').send(Buffer.concat([PDF, Buffer.alloc(5 * 1024 * 1024)]));
        assert.equal(big.status, 413);
    });
    t('AI summary is generated from record text only and handles AI outage', async () => {
        const a = await createUser(s.api);
        const id = (await s.api.post('/api/vault').set(a.auth).send({ title: 'Lipids', diagnosis: 'High LDL' })).body._id;
        const gen = mock.method(aiClient, 'generateText', async () => 'Your LDL is high.');
        const r = await s.api.post(`/api/vault/${id}/summary`).set(a.auth).send({ lang: 'en' });
        assert.equal(r.body.summary, 'Your LDL is high.');
        assert.match(gen.mock.calls[0].arguments[0], /High LDL/);
        mock.restoreAll();
        mock.method(aiClient, 'generateText', async () => { const e = new Error('x'); e.status = 502; e.expose = true; throw e; });
        assert.equal((await s.api.post(`/api/vault/${id}/summary`).set(a.auth).send({})).status, 502);
    });
    t('delete removes the record and its file', async () => {
        const a = await createUser(s.api);
        const id = (await s.api.post('/api/vault').set(a.auth).send({ title: 'x' })).body._id;
        await s.api.put(`/api/vault/${id}/file`).set(a.auth).set('Content-Type', 'application/pdf').send(PDF);
        assert.equal((await s.api.delete(`/api/vault/${id}`).set(a.auth)).status, 200);
        assert.equal((await s.api.get('/api/vault').set(a.auth)).body.length, 0);
    });
});
