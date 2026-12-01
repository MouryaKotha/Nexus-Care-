import nodemailer from 'nodemailer';
import config from '../config/env.js';
import logger from '../utils/logger.js';

let transporter;
const getTransporter = () => {
    transporter ??= nodemailer.createTransport({
        host: config.email.host,
        port: config.email.port,
        secure: config.email.port === 465,
        auth: { user: config.email.user, pass: config.email.pass },
    });
    return transporter;
};

/**
 * Sends an email through the SMTP server configured in the environment.
 * Returns { delivered: boolean }. When SMTP is not configured nothing is sent
 * (in development the message is written to the log so flows can be tested locally).
 */
export const sendEmail = async ({ to, subject, text, html }) => {
    if (!config.email.enabled) {
        if (!config.isProd) logger.info({ to, subject, text }, '[email:dev] SMTP not configured - email not sent');
        else logger.warn({ subject }, 'SMTP not configured - email not sent');
        return { delivered: false };
    }
    try {
        await getTransporter().sendMail({ from: config.email.from, to, subject, text, html });
        return { delivered: true };
    } catch (err) {
        logger.error({ msg: err.message }, 'Failed to send email');
        return { delivered: false };
    }
};

export default sendEmail;
