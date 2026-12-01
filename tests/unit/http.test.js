import '../helpers/env.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../../backend/app.js';

const api = request(createApp());

test('static server exposes pages and assets but never backend/config files', async () => {
    assert.equal((await api.get('/')).status, 200);
    assert.equal((await api.get('/login.html')).status, 200);
    assert.equal((await api.get('/src/js/auth.js')).status, 200);
    for (const p of ['/backend/server.js', '/backend/config/env.js', '/package.json', '/.env', '/.env.example', '/.git/config', '/README.md', '/src/js/../../package.json', '/%2e%2e/package.json'])
        assert.equal((await api.get(p)).status, 404, p);
});

test('security headers are set and x-powered-by hidden', async () => {
    const r = await api.get('/');
    assert.ok(r.headers['content-security-policy']);
    assert.equal(r.headers['x-content-type-options'], 'nosniff');
    assert.equal(r.headers['x-powered-by'], undefined);
});

test('CORS: unknown origins get no CORS headers; localhost allowed in dev/test', async () => {
    const evil = await api.get('/api/health').set('Origin', 'https://evil.example');
    assert.equal(evil.headers['access-control-allow-origin'], undefined);
    const ok = await api.get('/api/health').set('Origin', 'http://localhost:3000');
    assert.equal(ok.headers['access-control-allow-origin'], 'http://localhost:3000');
});

test('protected routes reject missing / forged tokens', async () => {
    for (const [m, p] of [['get', '/api/appointments'], ['post', '/api/ai/symptom-check'], ['get', '/api/family/mine'], ['post', '/api/blood/donor'], ['post', '/api/community/discussions'], ['post', '/api/consultation/escalate'], ['get', '/api/admin/doctors']]) {
        assert.equal((await api[m](p)).status, 401, `${m} ${p}`);
        assert.equal((await api[m](p).set('Authorization', 'Bearer not.a.token')).status, 401, `${m} ${p} forged`);
    }
});

test('validation errors return 400 with field details; malformed JSON is 400', async () => {
    const r = await api.post('/api/auth/register').send({ email: 'x', password: '1', role: 'admin' });
    assert.equal(r.status, 400);
    assert.ok(Array.isArray(r.body.details));
    const bad = await api.post('/api/auth/login').set('Content-Type', 'application/json').send('{bad');
    assert.equal(bad.status, 400);
});

test('Google login requires an ID token (email in body is not accepted)', async () => {
    const r = await api.post('/api/auth/google-login').send({ email: 'victim@example.com', firstName: 'x' });
    assert.equal(r.status, 400);
});

test('unknown API routes return JSON 404; health endpoint reports db state', async () => {
    assert.equal((await api.get('/api/does-not-exist')).status, 404);
    const h = await api.get('/api/health');
    assert.ok([200, 503].includes(h.status));
    assert.ok('status' in h.body);
});
