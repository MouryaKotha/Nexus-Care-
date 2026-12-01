import pino from 'pino';
import config from '../config/env.js';

const logger = pino({
    level: config.logLevel,
    // Never write credentials or tokens to the logs.
    redact: {
        paths: [
            'req.headers.authorization',
            'req.headers.cookie',
            'password',
            'body.password',
            '*.password',
            '*.token',
            '*.refreshToken',
            '*.credential',
        ],
        censor: '[redacted]',
    },
    ...(config.isProd || config.isTest ? {} : {
        transport: { target: 'pino-pretty', options: { colorize: true, translateTime: 'SYS:HH:MM:ss' } },
    }),
});

export default logger;
