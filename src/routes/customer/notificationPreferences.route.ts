import { Router } from 'express';

import {
  getMyNotificationPreferences,
  patchMyNotificationPreferences,
} from '../../controller/customer/notificationPreferences/notificationPreferences.controller';
import { orgAccessJwtMiddleware } from '../../middleware/auth/orgAccessJwt.middleware';
import { requireCustomerMiddleware } from '../../middleware/authorization/customerAuthorization.middleware';
import { validateRequest } from '../../middleware/validation/validate.middleware';
import { patchNotificationPreferencesBodySchema } from '../../schema/notificationPreferences/notificationPreferences.schema';

const router = Router();

router.get(
  '/',
  orgAccessJwtMiddleware,
  requireCustomerMiddleware,
  getMyNotificationPreferences,
);

router.patch(
  '/',
  orgAccessJwtMiddleware,
  requireCustomerMiddleware,
  validateRequest('notificationPreferences', {
    body: patchNotificationPreferencesBodySchema,
  }),
  patchMyNotificationPreferences,
);

export default router;
