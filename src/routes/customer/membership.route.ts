import { Router } from 'express';

import { getCustomerMembership } from '../../controller/customer/membership/membership.controller';
import { orgAccessJwtMiddleware } from '../../middleware/auth/orgAccessJwt.middleware';
import { requireCustomerMiddleware } from '../../middleware/authorization/customerAuthorization.middleware';

const router = Router();

router.get(
  '/',
  orgAccessJwtMiddleware,
  requireCustomerMiddleware,
  getCustomerMembership,
);

export default router;
