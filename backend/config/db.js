import mongoose from 'mongoose';
import config from './env.js';
import logger from '../utils/logger.js';

mongoose.set('strictQuery', true);

/**
 * Connects to MongoDB.
 *  - production: MONGODB_URI is mandatory and a failure is fatal (no silent fallback).
 *  - development: if the URI is missing/unreachable an in-memory MongoDB is started (data is lost on restart).
 */
const connectDB = async () => {
    const opts = { serverSelectionTimeoutMS: 8000 };
    if (config.mongoUri) {
        try {
            const conn = await mongoose.connect(config.mongoUri, opts);
            logger.info({ host: conn.connection.host }, 'MongoDB connected');
            return { memory: false };
        } catch (err) {
            if (!config.allowMemoryDb) {
                logger.fatal({ msg: err.message }, 'MongoDB connection failed');
                throw err;
            }
            logger.warn({ msg: err.message }, 'MongoDB unreachable - falling back to in-memory database (development only)');
        }
    } else if (!config.allowMemoryDb) {
        throw new Error('MONGODB_URI is required');
    }

    const { MongoMemoryServer } = await import('mongodb-memory-server');
    const server = await MongoMemoryServer.create();
    await mongoose.connect(server.getUri(), opts);
    logger.warn('Connected to in-memory MongoDB. DATA WILL BE LOST WHEN THE SERVER STOPS.');
    return { memory: true, server };
};

export const disconnectDB = () => mongoose.disconnect();
export default connectDB;
