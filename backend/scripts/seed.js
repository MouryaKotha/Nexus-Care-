// Usage: npm run seed:doctors | npm run seed:pharmacy   (explicit, manual action - never runs automatically)
import mongoose from 'mongoose';
import config, { assertConfig } from '../config/env.js';
import { seedDoctors, seedProducts } from '../services/devSeed.js';

assertConfig();
if (!config.mongoUri) { console.error('MONGODB_URI is required'); process.exit(1); }
const what = process.argv[2];
await mongoose.connect(config.mongoUri);
if (what === 'doctors') console.log(`Created ${await seedDoctors()} demo doctors (approved).`);
else if (what === 'pharmacy') console.log(`Seeded ${await seedProducts({ replace: process.argv.includes('--replace') })} products.`);
else console.error('Usage: seed.js doctors|pharmacy [--replace]');
await mongoose.disconnect();
