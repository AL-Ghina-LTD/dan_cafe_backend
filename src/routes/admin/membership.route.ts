import { Router } from 'express';

import { postAdminMembershipLookup } from '../../controller/admin/membership/membershipLookup.controller';
import { orgAccessJwtMiddleware } from '../../middleware/auth/orgAccessJwt.middleware';
import { requireRoleMiddleware } from '../../middleware/authorization/staffAuthorization.middleware';
import { validateRequest } from '../../middleware/validation/validate.middleware';
import { ORGANIZATION_ROLE_KEYS } from '../../modules/auth/roles/organizationRoleKeys';
import { membershipLookupBodySchema } from '../../schema/membership/membership.schema';

const router = Router();

const staffLookupRoles = [
  ORGANIZATION_ROLE_KEYS.ADMIN,
  ORGANIZATION_ROLE_KEYS.MANAGER,
  ORGANIZATION_ROLE_KEYS.EMPLOYEE,
] as const;

router.post(
  '/lookup',
  orgAccessJwtMiddleware,
  requireRoleMiddleware(...staffLookupRoles),
  validateRequest('membership', { body: membershipLookupBodySchema }),
  postAdminMembershipLookup,
);

export default router;
