import mongoose from 'mongoose';

let server;
/**
 * Connects to a throw-away database:
 *   - TEST_MONGODB_URI (e.g. CI service container), or
 *   - mongodb-memory-server (downloads a mongod binary on first use).
 * Returns { ok, reason }.
 */
export async function connectTestDb() {
    try {
        let uri = process.env.TEST_MONGODB_URI;
        if (uri) {
            const u = new URL(uri);
            u.pathname = `/nexus_test_${process.pid}_${Date.now()}`;
            uri = u.toString();
        } else {
            const { MongoMemoryServer } = await import('mongodb-memory-server');
            server = await MongoMemoryServer.create();
            uri = server.getUri();
        }
        await mongoose.connect(uri, { serverSelectionTimeoutMS: 8000 });
        await Promise.all(Object.values(mongoose.models).map((m) => m.init().catch(() => {}))); // build unique indexes
        return { ok: true };
    } catch (err) {
        return { ok: false, reason: `No MongoDB available for tests (${err.message.split('\n')[0]}). Set TEST_MONGODB_URI or allow mongodb-memory-server to download mongod.` };
    }
}

export async function disconnectTestDb() {
    if (mongoose.connection.readyState === 1 && process.env.TEST_MONGODB_URI) await mongoose.connection.dropDatabase().catch(() => {});
    await mongoose.disconnect();
    await server?.stop();
}

export async function clearDb() {
    await Promise.all(Object.values(mongoose.connection.collections).map((c) => c.deleteMany({})));
}

/** Some MongoDB-compatible servers (e.g. FerretDB) lack $slice support - used to skip, not hide, that one assertion. */
export async function supportsPushSlice() {
    const c = mongoose.connection.collection('__probe');
    await c.deleteMany({});
    for (let i = 0; i < 3; i++) await c.updateOne({ k: 1 }, { $push: { m: { $each: [i, i], $slice: -2 } } }, { upsert: true });
    const doc = await c.findOne({ k: 1 });
    await c.deleteMany({});
    return doc.m.length === 2;
}
