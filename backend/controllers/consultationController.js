import { alertContact, notifyUser } from '../services/notificationService.js';
import logger from '../utils/logger.js';

export const escalateMedicine = async (req, res) => {
    const { patientName, medicineName, time, emergencyContact, escalationLevel = 0 } = req.body;
    const who = patientName || `${req.user.firstName} ${req.user.lastName}`;
    const message = `ALERT: ${who} did not confirm taking ${medicineName}${time ? ` at ${time}` : ''}. Please check on them as soon as possible. - Nexus Care`;

    const result = await alertContact(emergencyContact, message);
    await notifyUser(req.user._id, {
        title: 'Medication escalation',
        message: result.delivered
            ? `Your contact was alerted (${result.channels.join(', ')}) about missed ${medicineName}.`
            : `Escalation for missed ${medicineName} was recorded, but no automatic alert could be sent. Please contact your emergency contact yourself.`,
        type: 'Emergency',
    });
    logger.info({ user: String(req.user._id), delivered: result.delivered, level: escalationLevel }, 'Medication escalation');

    res.status(200).json({
        success: true,
        delivered: result.delivered,
        channels: result.channels,
        message: result.delivered
            ? 'Emergency contact has been notified.'
            : 'Escalation recorded. Automatic alerts (email/SMS) are not configured, so please call your emergency contact directly.',
    });
};
