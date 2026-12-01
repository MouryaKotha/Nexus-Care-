import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import pinoHttp from 'pino-http';
import mongoose from 'mongoose';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

import config from './config/env.js';
import logger from './utils/logger.js';
import { sanitizeRequest } from './middleware/sanitize.js';
import { generalLimiter } from './middleware/rateLimiters.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';

import aiRoutes from './routes/aiRoutes.js';
import consultationRoutes from './routes/consultationRoutes.js';
import appointmentRoutes from './routes/appointmentRoutes.js';
import wellnessRoutes from './routes/wellnessRoutes.js';
import authRoutes from './routes/authRoutes.js';
import reviewRoutes from './routes/reviewRoutes.js';
import pharmacyRoutes from './routes/pharmacyRoutes.js';
import blogRoutes from './routes/blogRoutes.js';
import notificationRoutes from './routes/notificationRoutes.js';
import userRoutes from './routes/userRoutes.js';
import doctorRoutes from './routes/doctorRoutes.js';
import adminRoutes from './routes/adminRoutes.js';
import familyRoutes from './routes/familyRoutes.js';
import bloodRoutes from './routes/bloodRoutes.js';
import communityRoutes from './routes/communityRoutes.js';
import caregiverRoutes from './routes/caregiverRoutes.js';
import vaultRoutes from './routes/vaultRoutes.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');

const DEV_ORIGIN = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

const corsOptions = {
    origin(origin, cb) {
        // Same-origin / non-browser requests carry no Origin header.
        if (!origin) return cb(null, true);
        if (config.cors.origins.includes(origin)) return cb(null, true);
        if (!config.isProd && DEV_ORIGIN.test(origin)) return cb(null, true);
        return cb(null, false); // no CORS headers -> browser blocks it
    },
    credentials: false,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    maxAge: 600,
};

const helmetOptions = {
    contentSecurityPolicy: {
        useDefaults: true,
        directives: {
            'default-src': ["'self'"],
            // Pages use inline scripts/handlers and the Tailwind CDN; tightening this needs a build step.
            'script-src': ["'self'", "'unsafe-inline'", 'https://cdn.tailwindcss.com', 'https://cdnjs.cloudflare.com', 'https://cdn.jsdelivr.net', 'https://cdn.skypack.dev', 'https://accounts.google.com'],
            'script-src-attr': ["'unsafe-inline'"],
            'style-src': ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com', 'https://cdnjs.cloudflare.com', 'https://cdn.jsdelivr.net', 'https://accounts.google.com'],
            'font-src': ["'self'", 'https://fonts.gstatic.com', 'https://cdnjs.cloudflare.com', 'data:'],
            'img-src': ["'self'", 'data:', 'blob:', 'https:'],
            'connect-src': ["'self'", 'https://script.google.com', 'https://script.googleusercontent.com', 'https://accounts.google.com', 'https://cdn.jsdelivr.net'],
            'frame-src': ["'self'", 'https://accounts.google.com', 'https://maps.google.com', 'https://www.google.com'],
            'object-src': ["'none'"],
            'base-uri': ["'self'"],
            'form-action': ["'self'"],
            'frame-ancestors': ["'self'"],
            'upgrade-insecure-requests': config.isProd ? [] : null,
        },
    },
    crossOriginEmbedderPolicy: false,
    crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' }, // Google Sign-In popup
};

export function createApp() {
    const app = express();
    app.disable('x-powered-by');
    if (config.trustProxy) app.set('trust proxy', config.trustProxy);

    app.use(pinoHttp({
        logger,
        autoLogging: { ignore: (req) => req.url.startsWith('/api/health') || req.url === '/healthz' },
        customLogLevel: (req, res, err) => (err || res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info'),
        serializers: {
            req: (req) => ({ method: req.method, url: req.url.split('?')[0], id: req.id }),
            res: (res) => ({ statusCode: res.statusCode }),
        },
    }));
    app.use(helmet(helmetOptions));
    app.use(cors(corsOptions));
    app.use(express.json({ limit: '100kb' }));
    app.use(sanitizeRequest);

    // ---- Health check (no auth, no rate limit) ----
    const health = (req, res) => {
        const dbUp = mongoose.connection.readyState === 1;
        res.status(dbUp ? 200 : 503).json({
            status: dbUp ? 'ok' : 'degraded',
            db: dbUp ? 'connected' : 'disconnected',
            uptime: Math.round(process.uptime()),
            ai: config.ai.apiKey ? 'configured' : 'not_configured',
            email: config.email.enabled ? 'configured' : 'not_configured',
            timestamp: new Date().toISOString(),
        });
    };
    app.get('/api/health', health);
    app.get('/healthz', health);

    // Public, non-secret client configuration
    app.get('/api/config', (req, res) => res.json({ googleClientId: config.google.clientId || null }));

    // ---- API ----
    app.use('/api', generalLimiter);
    app.use('/api/auth', authRoutes);
    app.use('/api/ai', aiRoutes);
    app.use('/api/consultation', consultationRoutes);
    app.use('/api/appointments', appointmentRoutes);
    app.use('/api/doctors', doctorRoutes);
    app.use('/api/admin', adminRoutes);
    app.use('/api/wellness', wellnessRoutes);
    app.use('/api/reviews', reviewRoutes);
    app.use('/api/pharmacy', pharmacyRoutes);
    app.use('/api/blog', blogRoutes);
    app.use('/api/notifications', notificationRoutes);
    app.use('/api/users', userRoutes);
    app.use('/api/family', familyRoutes);
    app.use('/api/blood', bloodRoutes);
    app.use('/api/community', communityRoutes);
    app.use('/api/caregiver', caregiverRoutes);
    app.use('/api/vault', vaultRoutes);
    app.use('/api', notFoundHandler);

    // ---- Static frontend: ONLY the public site, never backend source, configs or dotfiles ----
    const pages = new Set(fs.readdirSync(ROOT).filter((f) => f.endsWith('.html')));
    const staticOpts = { dotfiles: 'deny', index: false, maxAge: config.isProd ? '1h' : 0 };
    app.use('/src/js', express.static(path.join(ROOT, 'src/js'), staticOpts));
    app.use('/src/styles', express.static(path.join(ROOT, 'src/styles'), staticOpts));
    app.use('/public', express.static(path.join(ROOT, 'public'), staticOpts));
    app.use((req, res, next) => {
        if (req.method !== 'GET' && req.method !== 'HEAD') return next();
        const name = req.path === '/' ? 'index.html' : req.path.slice(1);
        if (pages.has(name)) return res.sendFile(path.join(ROOT, name), { dotfiles: 'deny' });
        next();
    });

    app.use((req, res) => res.status(404).type('text/plain').send('Not found'));
    app.use(errorHandler);
    return app;
}

export default createApp;
