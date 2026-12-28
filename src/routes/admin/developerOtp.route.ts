import { Router } from 'express';

import {
  deleteAdminDeveloperOtpEntry,
  getAdminDeveloperOtpAudits,
  getAdminDeveloperOtpEntries,
  getAdminDeveloperOtpSettings,
  patchAdminDeveloperOtpEntry,
  postAdminDeveloperOtpEntry,
  putAdminDeveloperOtpEntryOtp,
  putAdminDeveloperOtpSettings,
} from '../../controller/admin/developerOtp/developerOtp.controller';
import { orgAccessJwtMiddleware } from '../../middleware/auth/orgAccessJwt.middleware';
import { requireOrganizationAdminMiddleware } from '../../middleware/authorization/staffAuthorization.middleware';
import { validateRequest } from '../../middleware/validation/validate.middleware';
import {
  changeDeveloperOtpBodySchema,
  createDeveloperOtpEntryBodySchema,
  developerOtpEntryParamsSchema,
  developerOtpSettingsBodySchema,
  listDeveloperOtpAuditsQuerySchema,
  updateDeveloperOtpEntryBodySchema,
} from '../../schema/developerOtp/developerOtp.schema';

const router = Router();

// Applied to the whole router, so a new endpoint here cannot be left open by mistake.
router.use(orgAccessJwtMiddleware, requireOrganizationAdminMiddleware);

const params = developerOtpEntryParamsSchema;

router.get('/settings', getAdminDeveloperOtpSettings);
router.put(
  '/settings',
  validateRequest('auth', { body: developerOtpSettingsBodySchema }),
  putAdminDeveloperOtpSettings,
);

router.get('/entries', getAdminDeveloperOtpEntries);
router.post(
  '/entries',
  validateRequest('auth', { body: createDeveloperOtpEntryBodySchema }),
  postAdminDeveloperOtpEntry,
);
router.patch(
  '/entries/:id',
  validateRequest('auth', { params, body: updateDeveloperOtpEntryBodySchema }),
  patchAdminDeveloperOtpEntry,
);
router.put(
  '/entries/:id/otp',
  validateRequest('auth', { params, body: changeDeveloperOtpBodySchema }),
  putAdminDeveloperOtpEntryOtp,
);
router.delete('/entries/:id', validateRequest('auth', { params }), deleteAdminDeveloperOtpEntry);

router.get(
  '/audits',
  validateRequest('auth', { query: listDeveloperOtpAuditsQuerySchema }),
  getAdminDeveloperOtpAudits,
);

export default router;
