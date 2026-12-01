import Activity from '../models/Activity.js';
import logger from '../utils/logger.js';

/** Records a user-visible activity entry (dashboard timeline). Never throws. */
export const recordActivity = async (userId, action, description) => {
    try {
        if (userId) await Activity.create({ user: userId, action, description });
    } catch (err) {
        logger.warn({ msg: err.message }, 'recordActivity failed');
    }
};
