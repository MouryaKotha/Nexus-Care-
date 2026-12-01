import './env.js';
import { before, after, beforeEach } from 'node:test';
import { connectTestDb, disconnectTestDb, clearDb } from './db.js';
import { makeApi } from './api.js';

/** Call once at the top of an integration test file. Returns a getter for the supertest agent. */
export function useIntegrationSuite() {
    const state = { api: null, skip: false };
    before(async () => {
        const r = await connectTestDb();
        if (!r.ok) { state.skip = r.reason; console.warn(`\n[integration] SKIPPED - ${r.reason}\n`); return; }
        state.api = await makeApi();
    });
    beforeEach(async () => { if (!state.skip) await clearDb(); });
    after(disconnectTestDb);
    return state;
}
