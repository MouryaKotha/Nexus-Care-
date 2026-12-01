import FamilyMember from '../models/FamilyMember.js';
import { getFamilyRole } from '../services/familyAccess.js';
import { forbidden, notFound, badRequest } from '../utils/httpError.js';
import { isValidObjectId } from 'mongoose';

/**
 * requireFamilyRole(['Primary Guardian', 'Caregiver'], { from: 'member' | 'family' })
 *  - from 'member' : route has :memberId or :id of a FamilyMember
 *  - from 'family' : family id comes from :familyId param or body.familyId
 * The caller's role is derived from THEIR relationship with the family, never from the target member.
 */
export const requireFamilyRole = (allowedRoles, { from = 'member' } = {}) => async (req, res, next) => {
    try {
        let familyId;
        if (from === 'member') {
            const memberId = req.params.memberId || req.params.id;
            if (!isValidObjectId(memberId)) throw badRequest('Invalid member id');
            const member = await FamilyMember.findById(memberId);
            if (!member) throw notFound('Family member not found');
            req.member = member;
            familyId = member.familyId;
        } else {
            familyId = req.params.familyId || req.body?.familyId;
            if (!isValidObjectId(familyId)) throw badRequest('Invalid family id');
        }

        const { family, role } = await getFamilyRole(req.user, familyId);
        if (!family) throw notFound('Family not found');
        // Do not reveal the existence of families the user does not belong to
        if (!role) throw notFound('Family not found');
        if (!allowedRoles.includes(role)) throw forbidden(`Your role (${role}) does not permit this action`);

        req.family = family;
        req.familyRole = role;
        next();
    } catch (err) {
        next(err);
    }
};

export default requireFamilyRole;
