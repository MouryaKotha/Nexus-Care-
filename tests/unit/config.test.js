import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '../..');
const run = (env) => spawnSync(process.execPath, ['backend/server.js'], {
    cwd: root, env: { PATH: process.env.PATH, ...env }, encoding: 'utf8', timeout: 20000,
});

test('production start is refused when secrets are missing (names only, no values)', () => {
    const r = run({ NODE_ENV: 'production' });
    assert.equal(r.status, 1);
    for (const name of ['JWT_SECRET', 'JWT_REFRESH_SECRET', 'MONGODB_URI', 'GEMINI_API_KEY', 'CLIENT_ORIGIN']) assert.match(r.stderr, new RegExp(name));
});

test('production start is refused for placeholder / short / identical secrets', () => {
    const same = 'z'.repeat(40);
    const r = run({ NODE_ENV: 'production', JWT_SECRET: same, JWT_REFRESH_SECRET: same, MONGODB_URI: 'mongodb://127.0.0.1:1/x', GEMINI_API_KEY: 'k', CLIENT_ORIGIN: 'https://example.com' });
    assert.equal(r.status, 1);
    assert.match(r.stderr, /must be different/);
    assert.doesNotMatch(r.stderr + r.stdout, new RegExp(same));
    const p = run({ NODE_ENV: 'production', JWT_SECRET: 'nexuscare_secret_key_123', JWT_REFRESH_SECRET: 'short', MONGODB_URI: 'mongodb://x', GEMINI_API_KEY: 'k', CLIENT_ORIGIN: 'https://example.com' });
    assert.equal(p.status, 1);
    assert.match(p.stderr, /JWT_SECRET is missing or still set to a placeholder/);
});

test('production never falls back to the in-memory database', () => {
    const r = run({ NODE_ENV: 'production', JWT_SECRET: 'a'.repeat(40), JWT_REFRESH_SECRET: 'b'.repeat(40), MONGODB_URI: 'mongodb://127.0.0.1:1/x?serverSelectionTimeoutMS=500', GEMINI_API_KEY: 'k', CLIENT_ORIGIN: 'https://example.com' });
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.doesNotMatch(r.stdout + r.stderr, /in-memory/i);
});
