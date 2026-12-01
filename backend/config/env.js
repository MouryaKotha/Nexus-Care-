import 'dotenv/config';
import crypto from 'crypto';

/**
 * Central, validated runtime configuration.
 *  - production: every required secret MUST be present, otherwise the process exits.
 *  - development/test: missing secrets are replaced with random per-process values
 *    (tokens become invalid after a restart, which is fine for local work).
 */
const NODE_ENV = process.env.NODE_ENV || 'development';
const isProd = NODE_ENV === 'production';
const isTest = NODE_ENV === 'test';

const PLACEHOLDERS = new Set([
    'your_gemini_api_key_here',
    'nexuscare_secret_key_123',
    'nexus_super_secret_key',
    'nexus_refresh_secret',
    'change_me',
    'changeme',
]);

const problems = [];
const warnings = [];

const secret = (name, { minLength = 32, required = isProd } = {}) => {
    const value = process.env[name];
    if (value && !PLACEHOLDERS.has(value.toLowerCase())) {
        if (value.length < minLength) {
            (isProd ? problems : warnings).push(`${name} must be at least ${minLength} characters long`);
        }
        return value;
    }
    if (required) {
        problems.push(`${name} is missing or still set to a placeholder value`);
        return undefined;
    }
    warnings.push(`${name} not set - using a random temporary value (tokens will not survive a restart)`);
    return crypto.randomBytes(48).toString('hex');
};

const list = (v) => (v ? v.split(',').map((s) => s.trim()).filter(Boolean) : []);
const int = (v, d) => (Number.isFinite(parseInt(v, 10)) ? parseInt(v, 10) : d);

const config = {
    env: NODE_ENV,
    isProd,
    isTest,
    port: int(process.env.PORT, 5000),
    trustProxy: process.env.TRUST_PROXY ? (Number.isNaN(Number(process.env.TRUST_PROXY)) ? process.env.TRUST_PROXY : Number(process.env.TRUST_PROXY)) : (isProd ? 1 : false),
    logLevel: process.env.LOG_LEVEL || (isTest ? 'silent' : 'info'),

    jwt: {
        accessSecret: secret('JWT_SECRET'),
        refreshSecret: secret('JWT_REFRESH_SECRET'),
        accessTtl: process.env.JWT_ACCESS_TTL || '15m',
        refreshTtl: process.env.JWT_REFRESH_TTL || '7d',
    },

    mongoUri: process.env.MONGODB_URI,
    // The in-memory database is a development convenience only.
    allowMemoryDb: !isProd && process.env.USE_MEMORY_DB !== 'false' && !isTest,
    seedDemoData: !isProd && process.env.SEED_DEMO_DATA !== 'false',

    cors: {
        origins: list(process.env.CLIENT_ORIGIN),
    },
    publicUrl: (process.env.PUBLIC_URL || `http://localhost:${int(process.env.PORT, 5000)}`).replace(/\/$/, ''),

    rateLimit: {
        windowMs: int(process.env.RATE_LIMIT_WINDOW_MS, 15 * 60 * 1000),
        general: int(process.env.RATE_LIMIT_GENERAL, 600),
        auth: int(process.env.RATE_LIMIT_AUTH, 20),
        ai: int(process.env.RATE_LIMIT_AI, 40),
    },

    ai: {
        apiKey: process.env.GEMINI_API_KEY && !PLACEHOLDERS.has(process.env.GEMINI_API_KEY) ? process.env.GEMINI_API_KEY : undefined,
        model: process.env.GEMINI_MODEL || 'gemini-flash-latest',
        maxOutputTokens: int(process.env.GEMINI_MAX_OUTPUT_TOKENS, 2048),
        timeoutMs: int(process.env.GEMINI_TIMEOUT_MS, 30000),
        maxInputChars: int(process.env.AI_MAX_INPUT_CHARS, 2000),
        maxTranslateChars: int(process.env.AI_MAX_TRANSLATE_CHARS, 8000),
        maxOutputChars: int(process.env.AI_MAX_OUTPUT_CHARS, 12000),
    },

    google: {
        clientId: process.env.GOOGLE_CLIENT_ID || undefined,
    },

    email: {
        host: process.env.EMAIL_HOST,
        port: int(process.env.EMAIL_PORT, 587),
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_PASS,
        from: process.env.EMAIL_FROM || 'Nexus Care <no-reply@nexuscare.local>',
        get enabled() { return Boolean(this.host && this.user && this.pass); },
    },

    sms: {
        // Optional (Twilio is a paid service - only used when YOU configure credentials).
        accountSid: process.env.TWILIO_ACCOUNT_SID,
        authToken: process.env.TWILIO_AUTH_TOKEN,
        from: process.env.TWILIO_FROM,
        get enabled() { return Boolean(this.accountSid && this.authToken && this.from); },
    },
};

if (isProd) {
    if (!config.mongoUri) problems.push('MONGODB_URI is required in production');
    if (!config.ai.apiKey) problems.push('GEMINI_API_KEY is required in production');
    if (config.cors.origins.length === 0) problems.push('CLIENT_ORIGIN is required in production (comma separated list of allowed origins)');
    if (config.jwt.accessSecret && config.jwt.accessSecret === config.jwt.refreshSecret) {
        problems.push('JWT_SECRET and JWT_REFRESH_SECRET must be different');
    }
}

/** Throws (never prints secret values) when the configuration is not usable. */
export const assertConfig = () => {
    if (problems.length) {
        const msg = `Invalid configuration:\n - ${problems.join('\n - ')}`;
        throw new Error(msg);
    }
    return warnings;
};

export const configWarnings = warnings;
export default config;
