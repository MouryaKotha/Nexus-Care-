import request from 'supertest';
import User from '../../backend/models/User.js';
import { hashPassword } from '../../backend/services/authService.js';

export const PASSWORD = 'Passw0rdTest';
let n = 0;

export const makeApi = async () => {
    const { createApp } = await import('../../backend/app.js');
    return request(createApp());
};

/** Creates a user directly in the DB and logs in through the real endpoint. */
export const createUser = async (api, { role = 'patient', doctorStatus, ...extra } = {}) => {
    n += 1;
    const email = extra.email || `user${n}_${Date.now()}@example.com`;
    const user = await User.create({
        firstName: extra.firstName || 'Test', lastName: extra.lastName || `User${n}`, email,
        password: await hashPassword(PASSWORD), role, authProvider: 'local', emailVerified: true,
        ...(role === 'doctor' && { doctorStatus: doctorStatus || 'approved', specialization: 'Cardiology', licenseNumber: 'L1', availableDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'], slotTimes: ['09:00 AM', '10:00 AM'] }),
        ...extra,
    });
    const res = await api.post('/api/auth/login').send({ email, password: PASSWORD });
    if (res.status !== 200) throw new Error(`login failed in helper: ${res.status} ${res.text}`);
    return { user, token: res.body.token, refreshToken: res.body.refreshToken, auth: { Authorization: `Bearer ${res.body.token}` } };
};

export const futureDate = (days = 3) => new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
