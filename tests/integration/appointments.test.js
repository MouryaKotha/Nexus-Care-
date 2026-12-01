import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { useIntegrationSuite } from '../helpers/suite.js';
import { createUser, futureDate } from '../helpers/api.js';
import Appointment from '../../backend/models/Appointment.js';
import Notification from '../../backend/models/Notification.js';

const s = useIntegrationSuite();
const t = (name, fn) => it(name, async (ctx) => { if (s.skip) return ctx.skip(s.skip); await fn(ctx); });

const payload = (doctorId, extra = {}) => ({ name: 'Pat', email: 'pat@example.com', doctor: 'Dr X', doctorId: String(doctorId), date: futureDate(), time: '09:00 AM', symptoms: 'cough', ...extra });

describe('doctors + appointments', () => {
    t('public listing shows only approved doctors without private data; filters work', async () => {
        await createUser(s.api, { role: 'doctor', firstName: 'Ok', lastName: 'Doc' });
        await createUser(s.api, { role: 'doctor', doctorStatus: 'pending', firstName: 'Pend', lastName: 'Ing' });
        const r = await s.api.get('/api/doctors');
        assert.equal(r.body.doctors.length, 1);
        const d = r.body.doctors[0];
        assert.equal(d.email, undefined); assert.equal(d.licenseNumber, undefined); assert.equal(d.password, undefined);
        assert.equal((await s.api.get('/api/doctors?q=Ok')).body.doctors.length, 1);
        assert.equal((await s.api.get('/api/doctors?q=(a%2B)%2B%24')).body.doctors.length, 0); // regex chars are escaped
    });

    t('books an appointment: server sets owner & status, ignores client-supplied fields', async () => {
        const doc = await createUser(s.api, { role: 'doctor' });
        const pat = await createUser(s.api);
        const other = await createUser(s.api);
        const r = await s.api.post('/api/appointments/book').set(pat.auth).send(payload(doc.user._id, { status: 'completed', user: String(other.user._id) }));
        assert.equal(r.status, 201);
        assert.equal(r.body.data.status, 'pending');
        assert.equal(r.body.data.user, String(pat.user._id));
        assert.equal(await Notification.countDocuments({ user: doc.user._id }), 1);
    });

    t('rejects past dates, invalid doctor and unauthenticated booking', async () => {
        const doc = await createUser(s.api, { role: 'doctor' });
        const pat = await createUser(s.api);
        assert.equal((await s.api.post('/api/appointments/book').set(pat.auth).send(payload(doc.user._id, { date: '2020-01-01' }))).status, 400);
        assert.equal((await s.api.post('/api/appointments/book').set(pat.auth).send(payload('507f1f77bcf86cd799439011'))).status, 400);
        assert.equal((await s.api.post('/api/appointments/book').send(payload(doc.user._id))).status, 401);
    });

    t('double booking the same doctor slot -> 409; slots endpoint hides booked times', async () => {
        const doc = await createUser(s.api, { role: 'doctor' });
        const a = await createUser(s.api); const b = await createUser(s.api);
        const p = payload(doc.user._id);
        assert.equal((await s.api.post('/api/appointments/book').set(a.auth).send(p)).status, 201);
        assert.equal((await s.api.post('/api/appointments/book').set(b.auth).send(p)).status, 409);
        const slots = await s.api.get(`/api/doctors/${doc.user._id}/slots?date=${p.date}`);
        assert.deepEqual(slots.body.available, ['10:00 AM']);
    });

    t('patients only see their own appointments; doctors see theirs; others get 404', async () => {
        const doc = await createUser(s.api, { role: 'doctor' });
        const a = await createUser(s.api); const b = await createUser(s.api);
        const booked = await s.api.post('/api/appointments/book').set(a.auth).send(payload(doc.user._id));
        const id = booked.body.data._id;
        assert.equal((await s.api.get('/api/appointments').set(a.auth)).body.length, 1);
        assert.equal((await s.api.get('/api/appointments').set(b.auth)).body.length, 0);
        assert.equal((await s.api.get('/api/appointments').set(doc.auth)).body.length, 1);
        assert.equal((await s.api.get(`/api/appointments/${id}`).set(b.auth)).status, 404);
        assert.equal((await s.api.patch(`/api/appointments/${id}/cancel`).set(b.auth).send({})).status, 404);
    });

    t('doctor confirms; patient cannot confirm; confirm needs the assigned doctor', async () => {
        const doc = await createUser(s.api, { role: 'doctor' });
        const doc2 = await createUser(s.api, { role: 'doctor' });
        const pat = await createUser(s.api);
        const id = (await s.api.post('/api/appointments/book').set(pat.auth).send(payload(doc.user._id))).body.data._id;
        assert.equal((await s.api.patch(`/api/appointments/${id}/confirm`).set(pat.auth)).status, 403);
        assert.equal((await s.api.patch(`/api/appointments/${id}/confirm`).set(doc2.auth)).status, 404);
        const ok = await s.api.patch(`/api/appointments/${id}/confirm`).set(doc.auth);
        assert.equal(ok.body.status, 'confirmed');
        assert.equal((await s.api.patch(`/api/appointments/${id}/confirm`).set(doc.auth)).status, 400);
        assert.equal((await s.api.patch(`/api/appointments/${id}/complete`).set(doc.auth)).body.status, 'completed');
    });

    t('cancel frees the slot; cancelled appointment cannot be rescheduled', async () => {
        const doc = await createUser(s.api, { role: 'doctor' });
        const a = await createUser(s.api); const b = await createUser(s.api);
        const p = payload(doc.user._id);
        const id = (await s.api.post('/api/appointments/book').set(a.auth).send(p)).body.data._id;
        const c = await s.api.patch(`/api/appointments/${id}/cancel`).set(a.auth).send({ reason: 'busy' });
        assert.equal(c.body.status, 'cancelled');
        assert.equal((await s.api.post('/api/appointments/book').set(b.auth).send(p)).status, 201);
        assert.equal((await s.api.patch(`/api/appointments/${id}/reschedule`).set(a.auth).send({ date: futureDate(5), time: '10:00 AM' })).status, 400);
    });

    t('reschedule moves the slot, resets to pending and blocks conflicts', async () => {
        const doc = await createUser(s.api, { role: 'doctor' });
        const a = await createUser(s.api); const b = await createUser(s.api);
        const p = payload(doc.user._id);
        const id1 = (await s.api.post('/api/appointments/book').set(a.auth).send(p)).body.data._id;
        await s.api.post('/api/appointments/book').set(b.auth).send({ ...p, time: '10:00 AM' });
        await s.api.patch(`/api/appointments/${id1}/confirm`).set(doc.auth);
        assert.equal((await s.api.patch(`/api/appointments/${id1}/reschedule`).set(a.auth).send({ date: p.date, time: '10:00 AM' })).status, 409);
        const r = await s.api.patch(`/api/appointments/${id1}/reschedule`).set(a.auth).send({ date: futureDate(6), time: '09:00 AM' });
        assert.equal(r.status, 200); assert.equal(r.body.status, 'pending');
    });

    t('doctor dashboard: only for doctors, aggregates counts', async () => {
        const doc = await createUser(s.api, { role: 'doctor' });
        const pat = await createUser(s.api);
        await s.api.post('/api/appointments/book').set(pat.auth).send(payload(doc.user._id));
        assert.equal((await s.api.get('/api/appointments/doctor/dashboard').set(pat.auth)).status, 403);
        const d = await s.api.get('/api/appointments/doctor/dashboard').set(doc.auth);
        assert.equal(d.status, 200);
        assert.equal(d.body.pending.length, 1); assert.equal(d.body.counts.pending, 1);
    });

    t('admin approves doctors; non-admins cannot', async () => {
        const admin = await createUser(s.api, { role: 'admin' });
        const doc = await createUser(s.api, { role: 'doctor', doctorStatus: 'pending' });
        assert.equal((await s.api.patch(`/api/admin/doctors/${doc.user._id}/status`).set(doc.auth).send({ status: 'approved' })).status, 403);
        assert.equal((await s.api.patch(`/api/admin/doctors/${doc.user._id}/status`).set(admin.auth).send({ status: 'approved' })).status, 200);
        assert.equal((await s.api.get('/api/doctors')).body.doctors.length, 1);
    });

    t('telemedicine booking creates a real appointment', async () => {
        const doc = await createUser(s.api, { role: 'doctor' });
        const pat = await createUser(s.api);
        const r = await s.api.post('/api/consultation/book-consultation').set(pat.auth).send({ doctorId: String(doc.user._id), mode: 'meet', time: '10:00 AM', meetLink: 'https://meet.google.com/abc-defg-hij' });
        assert.equal(r.status, 201);
        assert.equal(await Appointment.countDocuments({ user: pat.user._id, mode: 'google-meet' }), 1);
    });
});
