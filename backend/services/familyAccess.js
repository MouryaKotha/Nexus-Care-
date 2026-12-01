import Family from '../models/Family.js';
import FamilyMember from '../models/FamilyMember.js';

export const FAMILY_ROLES = ['Primary Guardian', 'Caregiver', 'Viewer', 'Emergency Contact'];

/**
 * Resolves what the signed-in user may do inside a family.
 *   - family owner            -> 'Primary Guardian'
 *   - member linked to user   -> that member's role (also linked by invited e-mail)
 *   - platform admin          -> 'Primary Guardian' (support access)
 * Returns null when the user has no relationship with the family.
 */
export const getFamilyRole = async (user, familyId) => {
    const family = await Family.findById(familyId).lean();
    if (!family) return { family: null, role: null };
    if (user.role === 'admin' || String(family.owner) === String(user._id)) return { family, role: 'Primary Guardian' };

    const membership = await FamilyMember.findOne({
        familyId,
        $or: [{ userId: user._id }, { email: user.email }],
    });
    if (!membership) return { family, role: null };
    if (!membership.userId) { membership.userId = user._id; await membership.save(); }
    return { family, role: membership.role, membership };
};
