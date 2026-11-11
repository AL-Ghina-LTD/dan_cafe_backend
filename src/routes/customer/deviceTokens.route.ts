import { Router } from 'express';

import {
  deleteCustomerDeviceToken,
  postCustomerDeviceToken,
} from '../../controller/customer/deviceTokens/deviceTokens.controller';
import { orgAccessJwtMiddleware } from '../../middleware/auth/orgAccessJwt.middleware';
import { requireCustomerMiddleware } from '../../middleware/authorization/customerAuthorization.middleware';
import { validateRequest } from '../../middleware/validation/validate.middleware';
import {
  registerDeviceTokenBodySchema,
  revokeDeviceTokenBodySchema,
} from '../../schema/deviceTokens/deviceToken.schema';

const router = Router();

router.post(
  '/',
  orgAccessJwtMiddleware,
  requireCustomerMiddleware,
  validateRequest('deviceTokens', { body: registerDeviceTokenBodySchema }),
  postCustomerDeviceToken,
);

router.delete(
  '/',
  orgAccessJwtMiddleware,
  requireCustomerMiddleware,
  validateRequest('deviceTokens', { body: revokeDeviceTokenBodySchema }),
  deleteCustomerDeviceToken,
);

export default router;
