import Notification from '../models/Notification.js';
import User from '../models/User.js';
import config from '../config/env.js';
import logger from '../utils/logger.js';
import { sendEmail } from './emailService.js';

/** Creates an in-app notification and (optionally) emails the user. Never throws. */
export const notifyUser = async (userId, { title, message, type = 'System', email = false }) => {
    try {
        if (!userId) return;
        await Notification.create({ user: userId, title, message, type });
        if (email) {
            const user = await User.findById(userId).select('email firstName');
            if (user) await sendEmail({ to: user.email, subject: `Nexus Care: ${title}`, text: message });
        }
    } catch (err) {
        logger.warn({ msg: err.message }, 'notifyUser failed');
    }
};

const isEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
const isPhone = (v) => /^\+?[\d\s()-]{7,20}$/.test(v);

/** Sends an SMS through Twilio's REST API (only when the operator configured credentials). */
export const sendSms = async (to, body) => {
    if (!config.sms.enabled) return { delivered: false, reason: 'sms_not_configured' };
    const { accountSid, authToken, from } = config.sms;
    try {
        const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`, {
            method: 'POST',
            headers: {
                Authorization: `Basic ${Buffer.from(`${accountSid}:${authToken}`).toString('base64')}`,
                'Content-Type': 'application/x-www-form-urlencoded',
            },
            body: new URLSearchParams({ To: to.replace(/[\s()-]/g, ''), From: from, Body: body }),
        });
        if (!res.ok) throw new Error(`Twilio responded ${res.status}`);
        return { delivered: true };
    } catch (err) {
        logger.error({ msg: err.message }, 'SMS delivery failed');
        return { delivered: false, reason: 'sms_failed' };
    }
};

/** Alerts an emergency contact by whatever real channel is configured. */
export const alertContact = async (contact, message) => {
    const channels = [];
    if (isEmail(contact)) {
        const r = await sendEmail({ to: contact, subject: 'Nexus Care - Missed medication alert', text: message });
        if (r.delivered) channels.push('email');
    } else if (isPhone(contact)) {
        const r = await sendSms(contact, message);
        if (r.delivered) channels.push('sms');
    }
    return { delivered: channels.length > 0, channels };
};
