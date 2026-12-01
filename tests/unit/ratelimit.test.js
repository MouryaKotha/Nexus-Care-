import { test } from 'node:test';
import assert from 'node:assert/strict';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'x'.repeat(40);
process.env.JWT_REFRESH_SECRET = 'y'.repeat(40);
process.env.RATE_LIMIT_AUTH = '3';
process.env.RATE_LIMIT_GENERAL = '1000';

test('auth endpoints are rate limited (429 after the configured number of attempts)', async () => {
    const request = (await import('supertest')).default;
    const { createApp } = await import('../../backend/app.js');
    const api = request(createApp());
    const statuses = [];
    for (let i = 0; i < 5; i++) statuses.push((await api.post('/api/auth/login').send({})).status);
    assert.deepEqual(statuses.slice(0, 3), [400, 400, 400]); // processed (rejected by validation, no DB needed)
    assert.equal(statuses[3], 429);
    assert.equal(statuses[4], 429);
});
