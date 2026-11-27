import { Router } from 'express';

import {
  getAdminBusinessSettings,
  getAdminBusinessSettingsAudits,
  putAdminBusinessSettings,
} from '../../controller/admin/settings/businessSettings.controller';
import {
  getAdminGeofenceSettings,
  putAdminGeofenceSettings,
} from '../../controller/admin/settings/geofenceSettings.controller';
import { orgAccessJwtMiddleware } from '../../middleware/auth/orgAccessJwt.middleware';
import { requireOrganizationAdminMiddleware } from '../../middleware/authorization/staffAuthorization.middleware';
import { validateRequest } from '../../middleware/validation/validate.middleware';
import {
  listBusinessConfigAuditsQuerySchema,
  updateBusinessSettingsBodySchema,
} from '../../schema/businessConfig/businessConfig.schema';
import { updateOrganizationGeofenceConfigBodySchema } from '../../schema/geofence/geofenceConfig.schema';

const router = Router();

const adminChain = [orgAccessJwtMiddleware, requireOrganizationAdminMiddleware] as const;

router.get('/business', ...adminChain, getAdminBusinessSettings);

router.put(
  '/business',
  ...adminChain,
  validateRequest('businessConfig', { body: updateBusinessSettingsBodySchema }),
  putAdminBusinessSettings,
);

router.get(
  '/business/audits',
  ...adminChain,
  validateRequest('businessConfig', { query: listBusinessConfigAuditsQuerySchema }),
  getAdminBusinessSettingsAudits,
);

router.get('/geofence', ...adminChain, getAdminGeofenceSettings);

router.put(
  '/geofence',
  ...adminChain,
  validateRequest('geofenceConfig', { body: updateOrganizationGeofenceConfigBodySchema }),
  putAdminGeofenceSettings,
);

export default router;
