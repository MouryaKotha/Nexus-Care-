// Usage: ADMIN_EMAIL=you@example.com ADMIN_PASSWORD='StrongPass123' npm run create-admin
import mongoose from 'mongoose';
import config, { assertConfig } from '../config/env.js';
import User from '../models/User.js';
import { hashPassword } from '../services/authService.js';
import { email as emailSchema, password as passwordSchema } from '../validators/common.js';

assertConfig();
const email = emailSchema.parse(process.env.ADMIN_EMAIL);
const password = passwordSchema.parse(process.env.ADMIN_PASSWORD);

await mongoose.connect(config.mongoUri);
const existing = await User.findOne({ email });
if (existing) {
    existing.role = 'admin';
    existing.password = await hashPassword(password);
    existing.emailVerified = true;
    await existing.save();
    console.log(`Updated existing user ${email} to admin.`);
} else {
    await User.create({ firstName: 'Admin', lastName: 'User', email, password: await hashPassword(password), role: 'admin', emailVerified: true, authProvider: 'local' });
    console.log(`Created admin ${email}.`);
}
await mongoose.disconnect();
