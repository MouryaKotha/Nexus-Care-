import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { useIntegrationSuite } from '../helpers/suite.js';
import { createUser } from '../helpers/api.js';

const s = useIntegrationSuite();
const t = (name, fn) => it(name, async (ctx) => { if (s.skip) return ctx.skip(s.skip); await fn(ctx); });

const setup = async () => {
    const owner = await createUser(s.api);
    const fam = (await s.api.post('/api/family').set(owner.auth).send({ name: 'The Lees' })).body;
    const mk = async (extra) => (await s.api.post('/api/family/member').set(owner.auth).send({ familyId: fam._id, name: 'Kid', ...extra })).body;
    return { owner, fam, mk };
};

describe('family access control', () => {
    t('creator becomes Primary Guardian and sees the family in /mine', async () => {
        const { owner, fam } = await setup();
        const mine = await s.api.get('/api/family/mine').set(owner.auth);
        assert.equal(mine.body.length, 1); assert.equal(mine.body[0].myRole, 'Primary Guardian');
        const dash = await s.api.get(`/api/family/dashboard/${fam._id}`).set(owner.auth);
        assert.equal(dash.status, 200); assert.equal(dash.body.totalMembers, 1);
    });

    t('strangers cannot read, write or even discover a family (404)', async () => {
        const { fam, mk } = await setup();
        const member = await mk({});
        const stranger = await createUser(s.api);
        for (const [m, p, b] of [
            ['get', `/api/family/dashboard/${fam._id}`], ['get', `/api/family/members/${fam._id}`],
            ['get', `/api/family/${member._id}/timeline`], ['get', `/api/family/member/${member._id}/emergency-card`],
            ['post', '/api/family/member', { familyId: fam._id, name: 'Hacker' }],
            ['post', `/api/family/member/${member._id}/documents`, { documentName: 'x', filePath: 'y' }],
            ['patch', `/api/family/member/${member._id}`, { name: 'x' }], ['delete', `/api/family/member/${member._id}`],
        ]) {
            const r = await s.api[m](p).set(stranger.auth).send(b || {});
            assert.equal(r.status, 404, `${m} ${p} -> ${r.status}`);
        }
    });

    t('role matrix: Caregiver / Viewer / Emergency Contact', async () => {
        const { owner, fam, mk } = await setup();
        const cg = await createUser(s.api), vw = await createUser(s.api), ec = await createUser(s.api);
        await mk({ name: 'CG', role: 'Caregiver', email: cg.user.email });
        await mk({ name: 'VW', role: 'Viewer', email: vw.user.email });
        const target = await mk({ name: 'EC', role: 'Emergency Contact', email: ec.user.email, healthProfile: { bloodGroup: 'O+', allergies: ['nuts'] } });
        const doc = { documentName: 'Lab', filePath: 'reports/lab.pdf' };

        // Caregiver: can read timeline, emergency card, add docs; cannot add members
        assert.equal((await s.api.get(`/api/family/${target._id}/timeline`).set(cg.auth)).status, 200);
        assert.equal((await s.api.post(`/api/family/member/${target._id}/documents`).set(cg.auth).send(doc)).status, 201);
        assert.equal((await s.api.post('/api/family/member').set(cg.auth).send({ familyId: fam._id, name: 'N' })).status, 403);
        // Viewer: timeline yes; emergency card / documents no
        assert.equal((await s.api.get(`/api/family/${target._id}/timeline`).set(vw.auth)).status, 200);
        assert.equal((await s.api.get(`/api/family/member/${target._id}/emergency-card`).set(vw.auth)).status, 403);
        assert.equal((await s.api.post(`/api/family/member/${target._id}/documents`).set(vw.auth).send(doc)).status, 403);
        // Viewer sees members without medical details
        const view = await s.api.get(`/api/family/members/${fam._id}`).set(vw.auth);
        assert.ok(view.body.every((m) => m.healthProfile === undefined));
        // Emergency contact: emergency card only
        assert.equal((await s.api.get(`/api/family/member/${target._id}/emergency-card`).set(ec.auth)).body.bloodGroup, 'O+');
        assert.equal((await s.api.get(`/api/family/${target._id}/timeline`).set(ec.auth)).status, 403);
        assert.equal((await s.api.get(`/api/family/members/${fam._id}`).set(owner.auth)).body.length, 4); // owner + 3
    });

    t('a target member\'s own role never grants the CALLER access (old RBAC bug)', async () => {
        const { fam, mk } = await setup();
        const stranger = await createUser(s.api);
        const guardianRow = await mk({ name: 'G2', role: 'Primary Guardian' }); // a member whose stored role is guardian
        assert.equal((await s.api.get(`/api/family/${guardianRow._id}/timeline`).set(stranger.auth)).status, 404);
        assert.equal((await s.api.get(`/api/family/dashboard/${fam._id}`).set(stranger.auth)).status, 404);
    });

    t('mass assignment: member creation only accepts whitelisted fields; cannot grant userId', async () => {
        const { owner, fam } = await setup();
        const other = await createUser(s.api);
        const r = await s.api.post('/api/family/member').set(owner.auth).send({ familyId: fam._id, name: 'M', userId: String(other.user._id), _id: '507f1f77bcf86cd799439011' });
        assert.equal(r.status, 201);
        assert.equal(r.body.userId, undefined);
        assert.notEqual(r.body._id, '507f1f77bcf86cd799439011');
    });

    t('timeline events + caregiver report use real data', async () => {
        const { owner, mk } = await setup();
        const m = await mk({});
        for (const eventType of ['ReminderTaken', 'ReminderTaken', 'ReminderMissed']) {
            assert.equal((await s.api.post(`/api/family/${m._id}/timeline`).set(owner.auth).send({ eventType, details: { medicine: 'Aspirin' } })).status, 201);
        }
        const rep = await s.api.get(`/api/caregiver/report/${m._id}`).set(owner.auth);
        assert.equal(rep.status, 200);
        assert.equal(rep.body.summary.takenDoses, 2); assert.equal(rep.body.summary.missedDoses, 1);
        assert.equal(rep.body.summary.adherenceRate, 67);
        const stranger = await createUser(s.api);
        assert.equal((await s.api.get(`/api/caregiver/report/${m._id}`).set(stranger.auth)).status, 404);
    });

    t('seed endpoint is admin-only', async () => {
        const u = await createUser(s.api);
        assert.equal((await s.api.get('/api/family/seed').set(u.auth)).status, 403);
    });

    t('owner cannot be removed; guardian can delete other members', async () => {
        const { owner, fam, mk } = await setup();
        const m = await mk({});
        const members = (await s.api.get(`/api/family/members/${fam._id}`).set(owner.auth)).body;
        const self = members.find((x) => x.relation === 'Self');
        assert.equal((await s.api.delete(`/api/family/member/${self._id}`).set(owner.auth)).status, 400);
        assert.equal((await s.api.delete(`/api/family/member/${m._id}`).set(owner.auth)).status, 200);
    });
});
