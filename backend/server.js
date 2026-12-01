import config, { assertConfig, configWarnings } from './config/env.js';
import logger from './utils/logger.js';

// Refuse to start with missing/placeholder production secrets.
try {
    assertConfig();
} catch (err) {
    // The message lists variable NAMES only, never values.
    console.error(`\n❌ ${err.message}\nSee .env.example and README.md for the required variables.\n`);
    process.exit(1);
}
for (const w of configWarnings) logger.warn(w);

const { default: connectDB, disconnectDB } = await import('./config/db.js');
const { createApp } = await import('./app.js');

let db;
try {
    db = await connectDB();
} catch (err) {
    logger.fatal({ msg: err.message }, 'Could not connect to the database - exiting');
    process.exit(1);
}

if (config.seedDemoData && db.memory) {
    const { seedDevData } = await import('./services/devSeed.js');
    await seedDevData();
}

const app = createApp();
const server = app.listen(config.port, () => {
    logger.info({ port: config.port, env: config.env }, `Nexus Care listening on http://localhost:${config.port}`);
});

const shutdown = async (signal) => {
    logger.info({ signal }, 'Shutting down');
    server.close(async () => {
        await disconnectDB().catch(() => {});
        await db?.server?.stop().catch(() => {});
        process.exit(0);
    });
    setTimeout(() => process.exit(1), 10000).unref();
};
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('unhandledRejection', (err) => logger.error({ err }, 'Unhandled rejection'));
