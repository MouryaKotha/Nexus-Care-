import { describe, it, mock, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { useIntegrationSuite } from '../helpers/suite.js';
import { createUser } from '../helpers/api.js';
import Product from '../../backend/models/Product.js';
import Notification from '../../backend/models/Notification.js';
import aiClient from '../../backend/ai/gemini/geminiConfig.js';

const s = useIntegrationSuite();
const t = (name, fn) => it(name, async (ctx) => { if (s.skip) return ctx.skip(s.skip); await fn(ctx); });
afterEach(() => mock.restoreAll());

describe('pharmacy', () => {
    t('order total is computed on the server; client price/total ignored', async () => {
        const u = await createUser(s.api);
        const a = await Product.create({ name: 'A', description: 'd', price: 100, category: 'Medicine' });
        const b = await Product.create({ name: 'B', description: 'd', price: 50.5, category: 'Wellness' });
        const r = await s.api.post('/api/pharmacy/orders').set(u.auth).send({ items: [{ productId: String(a._id), quantity: 2, price: 1 }, { _id: String(b._id), quantity: 1 }], totalPrice: 1 });
        assert.equal(r.status, 201);
        assert.equal(r.body.totalPrice, 250.5);
        assert.deepEqual(r.body.items.map((i) => i.price).sort(), [100, 50.5]);
    });
    t('rejects unknown products, out-of-stock, quantity abuse, anonymous', async () => {
        const u = await createUser(s.api);
        const p = await Product.create({ name: 'OOS', description: 'd', price: 10, category: 'Medicine', inStock: false });
        assert.equal((await s.api.post('/api/pharmacy/orders').set(u.auth).send({ items: [{ productId: '507f1f77bcf86cd799439011', quantity: 1 }] })).status, 400);
        assert.equal((await s.api.post('/api/pharmacy/orders').set(u.auth).send({ items: [{ productId: String(p._id), quantity: 1 }] })).status, 400);
        assert.equal((await s.api.post('/api/pharmacy/orders').set(u.auth).send({ items: [{ productId: String(p._id), quantity: 9999 }] })).status, 400);
        assert.equal((await s.api.post('/api/pharmacy/orders').send({ items: [] })).status, 401);
    });
    t('orders and prescriptions are private; only doctors issue prescriptions', async () => {
        const pat = await createUser(s.api), other = await createUser(s.api), doc = await createUser(s.api, { role: 'doctor' });
        const body = { patientEmail: pat.user.email, medicines: [{ name: 'Paracetamol', dosage: '500mg' }] };
        assert.equal((await s.api.post('/api/pharmacy/prescriptions').set(pat.auth).send(body)).status, 403);
        assert.equal((await s.api.post('/api/pharmacy/prescriptions').set(doc.auth).send(body)).status, 201);
        assert.equal((await s.api.get('/api/pharmacy/prescriptions').set(pat.auth)).body.length, 1);
        assert.equal((await s.api.get('/api/pharmacy/prescriptions').set(other.auth)).body.length, 0);
        assert.equal(await Notification.countDocuments({ user: pat.user._id, type: 'Prescription' }), 1);
    });
    t('product catalogue is public', async () => {
        await Product.create({ name: 'A', description: 'd', price: 1, category: 'Medicine' });
        assert.equal((await s.api.get('/api/pharmacy/products')).body.length, 1);
    });
});

describe('blood donors', () => {
    const donor = { name: 'Dan', age: 30, gender: 'Male', bloodGroup: 'O-', phone: '+91 98765 43210', location: 'Hyderabad' };
    t('registration requires login and validates input', async () => {
        const u = await createUser(s.api);
        assert.equal((await s.api.post('/api/blood/donor').send(donor)).status, 401);
        assert.equal((await s.api.post('/api/blood/donor').set(u.auth).send({ ...donor, age: 12 })).status, 400);
        assert.equal((await s.api.post('/api/blood/donor').set(u.auth).send({ ...donor, bloodGroup: 'Z+' })).status, 400);
        assert.equal((await s.api.post('/api/blood/donor').set(u.auth).send(donor)).status, 201);
    });
    t('matching uses compatibility + escaped location; requires login (PII)', async () => {
        const u = await createUser(s.api);
        await s.api.post('/api/blood/donor').set(u.auth).send(donor);
        await s.api.post('/api/blood/donor').set(u.auth).send({ ...donor, name: 'Ann', bloodGroup: 'A+' });
        assert.equal((await s.api.get('/api/blood/match/AB+/hyderabad')).status, 401);
        assert.equal((await s.api.get('/api/blood/match/B+/hyderabad').set(u.auth)).body.data.length, 1); // only O- is compatible with B+ among donors
        assert.equal((await s.api.get('/api/blood/match/A-/hyderabad').set(u.auth)).body.data.length, 1);
        assert.equal((await s.api.get('/api/blood/match/O-/(.*)+').set(u.auth)).body.data.length, 0);
    });
    t('users can only edit/delete their own donor profile', async () => {
        const a = await createUser(s.api), b = await createUser(s.api);
        const id = (await s.api.post('/api/blood/donor').set(a.auth).send(donor)).body.data._id;
        assert.equal((await s.api.patch(`/api/blood/donor/${id}`).set(b.auth).send({ available: false })).status, 403);
        assert.equal((await s.api.patch(`/api/blood/donor/${id}`).set(a.auth).send({ available: false })).body.data.available, false);
        assert.equal((await s.api.delete(`/api/blood/donor/${id}`).set(b.auth)).status, 403);
    });
    t('stock updates restricted to doctors/admins; reading is public', async () => {
        const pat = await createUser(s.api), doc = await createUser(s.api, { role: 'doctor' });
        const stock = { hospitalName: 'City', location: 'Hyd', bloodGroup: 'A+', unitsAvailable: 5 };
        assert.equal((await s.api.post('/api/blood/stock').set(pat.auth).send(stock)).status, 403);
        await s.api.post('/api/blood/stock').set(doc.auth).send(stock);
        await s.api.post('/api/blood/stock').set(doc.auth).send({ ...stock, unitsAvailable: 9 });
        const r = await s.api.get('/api/blood/stock');
        assert.equal(r.body.data.length, 1); assert.equal(r.body.data[0].unitsAvailable, 9);
    });
});

describe('blood requests & donor list', () => {
    const req = { patientName: 'Pat', bloodGroup: 'O-', unitsRequired: 2, hospitalName: 'City Hospital', location: 'Hyderabad', urgency: 'Critical', contactPhone: '+91 98765 43210' };
    t('requests need login, validate input and are listed to signed-in users', async () => {
        const u = await createUser(s.api);
        assert.equal((await s.api.post('/api/blood/request').send(req)).status, 401);
        assert.equal((await s.api.post('/api/blood/request').set(u.auth).send({ ...req, unitsRequired: 0 })).status, 400);
        assert.equal((await s.api.post('/api/blood/request').set(u.auth).send({ ...req, contactPhone: 'abc' })).status, 400);
        const ok = await s.api.post('/api/blood/request').set(u.auth).send({ ...req, status: 'Fulfilled', requestedBy: '507f1f77bcf86cd799439011' });
        assert.equal(ok.status, 201);
        assert.equal(ok.body.data.status, 'Open');
        assert.equal(ok.body.data.requestedBy, String(u.user._id));
        assert.equal((await s.api.get('/api/blood/requests').set(u.auth)).body.data.length, 1);
        assert.equal((await s.api.get('/api/blood/requests')).status, 401);
    });
    t('donors donated < 90 days ago are rejected and hidden from lists', async () => {
        const u = await createUser(s.api);
        const donor = { name: 'Dan', age: 30, gender: 'Male', bloodGroup: 'A+', phone: '+91 98765 43210', location: 'Hyd' };
        const recent = new Date(Date.now() - 10 * 86400000).toISOString().slice(0, 10);
        const old = new Date(Date.now() - 200 * 86400000).toISOString().slice(0, 10);
        assert.equal((await s.api.post('/api/blood/donor').set(u.auth).send({ ...donor, lastDonationDate: recent })).status, 400);
        assert.equal((await s.api.post('/api/blood/donor').set(u.auth).send({ ...donor, lastDonationDate: old })).status, 201);
        assert.equal((await s.api.get('/api/blood/donors').set(u.auth)).body.data.length, 1);
        assert.equal((await s.api.get('/api/blood/donors')).status, 401);
    });
});

describe('community', () => {
    t('posting needs login; approved posts are public, rejected ones are not saved, AI failure holds the post', async () => {
        const u = await createUser(s.api, { firstName: 'Cara', lastName: 'Cole' });
        const post = { title: 'My journey', content: 'Sharing my recovery story', category: 'Support', type: 'support' };
        assert.equal((await s.api.post('/api/community/discussions').send(post)).status, 401);

        mock.method(aiClient, 'generateText', async () => '{"decision":"Approved","score":0.95,"reason":"fine","flaggedTerms":[]}');
        const ok = await s.api.post('/api/community/discussions').set(u.auth).send(post);
        assert.equal(ok.status, 201); assert.equal(ok.body.discussion.author, 'Cara Cole');
        assert.equal((await s.api.get('/api/community/discussions')).body.discussions.length, 1);

        mock.restoreAll();
        mock.method(aiClient, 'generateText', async () => '{"decision":"Rejected","score":0.1,"reason":"abuse","flaggedTerms":["x"]}');
        assert.equal((await s.api.post('/api/community/discussions').set(u.auth).send(post)).status, 400);

        mock.restoreAll();
        mock.method(aiClient, 'generateText', async () => { throw new Error('down'); });
        const held = await s.api.post('/api/community/discussions').set(u.auth).send({ ...post, title: 'Held post' });
        assert.equal(held.body.discussion.status, 'Pending');
        assert.equal((await s.api.get('/api/community/discussions')).body.discussions.length, 1); // anonymous: only approved
        assert.equal((await s.api.get('/api/community/discussions').set(u.auth)).body.discussions.length, 2); // author sees own pending
    });
    t('only author/admin can delete; moderation queue is admin-only', async () => {
        const a = await createUser(s.api), b = await createUser(s.api), admin = await createUser(s.api, { role: 'admin' });
        mock.method(aiClient, 'generateText', async () => '{"decision":"Approved","score":1,"reason":"ok","flaggedTerms":[]}');
        const id = (await s.api.post('/api/community/discussions').set(a.auth).send({ title: 'Hello', content: 'World wide', category: 'x', type: 'tips' })).body.discussion._id;
        assert.equal((await s.api.delete(`/api/community/discussions/${id}`).set(b.auth)).status, 403);
        assert.equal((await s.api.get('/api/community/moderation').set(a.auth)).status, 403);
        assert.equal((await s.api.get('/api/community/moderation').set(admin.auth)).status, 200);
        assert.equal((await s.api.delete(`/api/community/discussions/${id}`).set(a.auth)).status, 200);
    });
});

describe('misc modules', () => {
    t('wellness log is private, validated and persisted (regression: missing mongoose import)', async () => {
        const u = await createUser(s.api), v = await createUser(s.api);
        assert.equal((await s.api.post('/api/wellness/log').send({})).status, 401);
        assert.equal((await s.api.post('/api/wellness/log').set(u.auth).send({ mood: 'Angry' })).status, 400);
        const ok = await s.api.post('/api/wellness/log').set(u.auth).send({ mood: 'Happy', sleep: 8, water: 8, exercise: 30, energy: 4 });
        assert.equal(ok.status, 201);
        assert.equal((await s.api.get('/api/wellness/logs').set(u.auth)).body.length, 1);
        assert.equal((await s.api.get('/api/wellness/logs').set(v.auth)).body.length, 0);
    });
    t('reviews: author name from account, one per doctor, rating bounds, rating aggregated', async () => {
        const u = await createUser(s.api, { firstName: 'Rae', lastName: 'Ray' });
        const doc = await createUser(s.api, { role: 'doctor' });
        const body = { doctorId: String(doc.user._id), doctorName: 'Dr', rating: 4, comment: 'Great care' };
        assert.equal((await s.api.post('/api/reviews').set(u.auth).send({ ...body, rating: 9 })).status, 400);
        const r = await s.api.post('/api/reviews').set(u.auth).send(body);
        assert.equal(r.status, 201); assert.equal(r.body.userName, 'Rae Ray');
        assert.equal((await s.api.post('/api/reviews').set(u.auth).send(body)).status, 409);
        assert.equal((await s.api.get(`/api/doctors/${doc.user._id}`)).body.rating, 4);
        assert.equal((await s.api.get(`/api/reviews/${doc.user._id}`)).body.length, 1);
    });
    t('notifications are per-user and cannot be read by others', async () => {
        const a = await createUser(s.api), b = await createUser(s.api);
        const n = await Notification.create({ user: a.user._id, title: 't', message: 'm' });
        assert.equal((await s.api.get('/api/notifications').set(a.auth)).body.length, 1);
        assert.equal((await s.api.get('/api/notifications').set(b.auth)).body.length, 0);
        assert.equal((await s.api.put(`/api/notifications/${n._id}/read`).set(b.auth)).status, 404);
        assert.equal((await s.api.put(`/api/notifications/${n._id}/read`).set(a.auth)).status, 200);
    });
    t('blog: public read, admin-only write', async () => {
        const u = await createUser(s.api), admin = await createUser(s.api, { role: 'admin' });
        const a = { title: 'Sleep well', content: 'Some long article content', category: 'Wellness' };
        assert.equal((await s.api.post('/api/blog').set(u.auth).send(a)).status, 403);
        assert.equal((await s.api.post('/api/blog').set(admin.auth).send(a)).status, 201);
        assert.equal((await s.api.get('/api/blog')).body.length, 1);
    });
    t('escalation is truthful: reports delivered=false when no provider is configured', async () => {
        const u = await createUser(s.api);
        const r = await s.api.post('/api/consultation/escalate').set(u.auth).send({ medicineName: 'Aspirin', emergencyContact: '+91 98765 43210' });
        assert.equal(r.status, 200); assert.equal(r.body.delivered, false);
        assert.match(r.body.message, /not configured/i);
        assert.equal(await Notification.countDocuments({ user: u.user._id, type: 'Emergency' }), 1);
        assert.equal((await s.api.post('/api/consultation/escalate').set(u.auth).send({ medicineName: 'x', emergencyContact: 'bad' })).status, 400);
    });
    t('NoSQL operator injection in login is neutralised', async () => {
        await createUser(s.api, { email: 'victim@example.com' });
        const r = await s.api.post('/api/auth/login').send({ email: { $gt: '' }, password: { $gt: '' } });
        assert.equal(r.status, 400);
    });
    t('error responses never leak stack traces or internals', async () => {
        const u = await createUser(s.api);
        const r = await s.api.get('/api/appointments/not-an-id').set(u.auth);
        assert.equal(r.status, 400);
        assert.doesNotMatch(JSON.stringify(r.body), /at .*\.js|node_modules|mongoose/i);
    });
});
