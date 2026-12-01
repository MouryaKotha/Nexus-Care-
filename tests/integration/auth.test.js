import { describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';
import { useIntegrationSuite } from '../helpers/suite.js';
import { createUser, PASSWORD } from '../helpers/api.js';
import User from '../../backend/models/User.js';
import { googleVerifier } from '../../backend/services/authService.js';
import { sha256 } from '../../backend/utils/tokens.js';

const s = useIntegrationSuite();
const t = (name, fn) => it(name, async (ctx) => { if (s.skip) return ctx.skip(s.skip); await fn(ctx); });

const reg = { firstName: 'Ann', lastName: 'Lee', email: 'ann@example.com', password: PASSWORD };

describe('auth', () => {
    t('registers a patient, stores a bcrypt hash, never returns the password', async () => {
        const r = await s.api.post('/api/auth/register').send(reg);
        assert.equal(r.status, 201);
        assert.equal(r.body.role, 'patient');
        assert.ok(r.body.token && r.body.refreshToken);
        assert.equal(r.body.password, undefined);
        const u = await User.findOne({ email: reg.email }).select('+password +refreshTokenHash');
        assert.match(u.password, /^\$2[aby]\$/);
        assert.equal(u.refreshTokenHash, sha256(r.body.refreshToken)); // only the hash is stored
    });

    t('cannot self-assign admin; extra privilege fields ignored', async () => {
        const r = await s.api.post('/api/auth/register').send({ ...reg, role: 'admin' });
        assert.equal(r.status, 400);
        const ok = await s.api.post('/api/auth/register').send({ ...reg, isActive: false, doctorStatus: 'approved', emailVerified: true });
        assert.equal(ok.status, 201);
        const u = await User.findOne({ email: reg.email });
        assert.equal(u.role, 'patient'); assert.equal(u.emailVerified, false); assert.equal(u.doctorStatus, undefined);
    });

    t('doctor registration starts as pending and is not publicly listed', async () => {
        const r = await s.api.post('/api/auth/register').send({ ...reg, role: 'doctor', specialization: 'ENT', licenseNumber: 'MCI-1' });
        assert.equal(r.status, 201);
        assert.equal(r.body.doctorStatus, 'pending');
        const list = await s.api.get('/api/doctors');
        assert.equal(list.body.doctors.length, 0);
    });

    t('duplicate email -> 409', async () => {
        await s.api.post('/api/auth/register').send(reg);
        assert.equal((await s.api.post('/api/auth/register').send({ ...reg, email: 'ANN@example.com' })).status, 409);
    });

    t('login: generic error for unknown user and wrong password', async () => {
        await s.api.post('/api/auth/register').send(reg);
        const a = await s.api.post('/api/auth/login').send({ email: reg.email, password: 'WrongPass123' });
        const b = await s.api.post('/api/auth/login').send({ email: 'nobody@example.com', password: 'WrongPass123' });
        assert.equal(a.status, 401); assert.equal(b.status, 401);
        assert.equal(a.body.message, b.body.message);
    });

    t('profile requires a valid access token; refresh token is not accepted as access token', async () => {
        const { body } = await s.api.post('/api/auth/register').send(reg);
        assert.equal((await s.api.get('/api/auth/profile').set('Authorization', `Bearer ${body.token}`)).status, 200);
        assert.equal((await s.api.get('/api/auth/profile').set('Authorization', `Bearer ${body.refreshToken}`)).status, 401);
    });

    t('refresh rotates tokens; old refresh token is rejected and revokes the session', async () => {
        const { body } = await s.api.post('/api/auth/register').send(reg);
        const r1 = await s.api.post('/api/auth/refresh').send({ token: body.refreshToken });
        assert.equal(r1.status, 200);
        assert.ok(r1.body.token && r1.body.refreshToken);
        assert.notEqual(r1.body.refreshToken, body.refreshToken);
        assert.equal((await s.api.post('/api/auth/refresh').send({ token: body.refreshToken })).status, 403); // reuse
        assert.equal((await s.api.post('/api/auth/refresh').send({ token: r1.body.refreshToken })).status, 403); // revoked
    });

    t('logout revokes the refresh token', async () => {
        const { body } = await s.api.post('/api/auth/register').send(reg);
        await s.api.post('/api/auth/logout').set('Authorization', `Bearer ${body.token}`).expect(200);
        assert.equal((await s.api.post('/api/auth/refresh').send({ token: body.refreshToken })).status, 403);
    });

    t('deactivated users cannot use existing tokens', async () => {
        const u = await createUser(s.api);
        await User.updateOne({ _id: u.user._id }, { isActive: false });
        assert.equal((await s.api.get('/api/auth/profile').set(u.auth)).status, 401);
    });

    t('google login: verifies ID token server-side; never trusts body email', async () => {
        const verify = mock.method(googleVerifier, 'verify', async (cred) => {
            if (cred === 'good-credential-good-credential') return { email: 'g@example.com', email_verified: true, sub: 'sub-1', given_name: 'Gina', family_name: 'Go' };
            if (cred === 'unverified-credential-unverified') return { email: 'u@example.com', email_verified: false, sub: 'sub-2' };
            const e = new Error('Invalid Google credential'); e.status = 401; throw e;
        });
        try {
            assert.equal((await s.api.post('/api/auth/google-login').send({ credential: 'forged-credential-forged-credential', email: 'admin@example.com' })).status, 401);
            assert.equal((await s.api.post('/api/auth/google-login').send({ credential: 'unverified-credential-unverified' })).status, 401);
            const ok = await s.api.post('/api/auth/google-login').send({ credential: 'good-credential-good-credential', role: 'admin' });
            assert.equal(ok.status, 200);
            assert.equal(ok.body.role, 'patient');
            assert.equal(ok.body.email, 'g@example.com');
            assert.equal(await User.countDocuments({ email: 'admin@example.com' }), 0);
        } finally { verify.mock.restore(); }
    });

    t('password reset: generic response, single-use token, revokes sessions', async () => {
        const { body } = await s.api.post('/api/auth/register').send(reg);
        const unknown = await s.api.post('/api/auth/forgot-password').send({ email: 'ghost@example.com' });
        const known = await s.api.post('/api/auth/forgot-password').send({ email: reg.email });
        assert.equal(unknown.status, 200); assert.deepEqual(unknown.body, known.body);

        // The raw token only exists in the e-mail; emulate by planting a known token hash.
        const raw = 'a'.repeat(64);
        await User.updateOne({ email: reg.email }, { passwordResetTokenHash: sha256(raw), passwordResetExpires: new Date(Date.now() + 60000) });
        assert.equal((await s.api.post('/api/auth/reset-password').send({ token: raw, password: 'weak' })).status, 400);
        assert.equal((await s.api.post('/api/auth/reset-password').send({ token: raw, password: 'BrandNew123' })).status, 200);
        assert.equal((await s.api.post('/api/auth/reset-password').send({ token: raw, password: 'BrandNew456' })).status, 400); // single use
        assert.equal((await s.api.post('/api/auth/refresh').send({ token: body.refreshToken })).status, 403);
        assert.equal((await s.api.post('/api/auth/login').send({ email: reg.email, password: 'BrandNew123' })).status, 200);
        assert.equal((await s.api.post('/api/auth/login').send({ email: reg.email, password: PASSWORD })).status, 401);
    });

    t('email verification: valid token verifies, expired/invalid fails', async () => {
        await s.api.post('/api/auth/register').send(reg);
        const raw = 'b'.repeat(64);
        await User.updateOne({ email: reg.email }, { emailVerificationTokenHash: sha256(raw), emailVerificationExpires: new Date(Date.now() - 1000) });
        assert.equal((await s.api.post('/api/auth/verify-email').send({ token: raw })).status, 400);
        await User.updateOne({ email: reg.email }, { emailVerificationExpires: new Date(Date.now() + 60000) });
        assert.equal((await s.api.post('/api/auth/verify-email').send({ token: raw })).status, 200);
        assert.equal((await User.findOne({ email: reg.email })).emailVerified, true);
    });

    t('profile update whitelists fields (cannot change role/email) and requires current password', async () => {
        const u = await createUser(s.api);
        const bad = await s.api.patch('/api/auth/profile').set(u.auth).send({ role: 'admin' });
        assert.equal(bad.status, 400);
        const ok = await s.api.patch('/api/auth/profile').set(u.auth).send({ firstName: 'Neo' });
        assert.equal(ok.body.firstName, 'Neo');
        assert.equal((await s.api.patch('/api/auth/profile').set(u.auth).send({ newPassword: 'Another123' })).status, 400);
        assert.equal((await s.api.patch('/api/auth/profile').set(u.auth).send({ currentPassword: PASSWORD, newPassword: 'Another123' })).status, 200);
    });
});
