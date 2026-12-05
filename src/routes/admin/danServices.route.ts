import { Router } from 'express';

import * as adminDanServices from '../../controller/admin/danServices/adminDanServices.controller';
import { orgAccessJwtMiddleware } from '../../middleware/auth/orgAccessJwt.middleware';
import {
  requireOrganizationAdminMiddleware,
  requireRoleMiddleware,
} from '../../middleware/authorization/staffAuthorization.middleware';
import { validateRequest } from '../../middleware/validation/validate.middleware';
import {
  adminDanServicesCornerChoiceUpsertBodySchema,
  adminDanServicesCornerUpsertBodySchema,
  adminDanServicesCropUpsertBodySchema,
  adminDanServicesCropsPageBodySchema,
  adminDanServicesPackageUpsertBodySchema,
  adminDanServicesRoasteryUpdateBodySchema,
  danServicesPaginationQuerySchema,
  danServicesSlugIdParamSchema,
} from '../../schema/danServices/danServices.schema';
import { isActivePatchBodySchema } from '../../schema/menu/shared.schema';

const router = Router();
const requireEnquiryStaff = requireRoleMiddleware('ADMIN', 'MANAGER');
const requireCatalogueAdmin = requireOrganizationAdminMiddleware;

router.get(
  '/roastery',
  orgAccessJwtMiddleware,
  requireEnquiryStaff,
  adminDanServices.adminGetRoastery,
);
router.put(
  '/roastery',
  orgAccessJwtMiddleware,
  requireCatalogueAdmin,
  validateRequest('danServices', { body: adminDanServicesRoasteryUpdateBodySchema }),
  adminDanServices.adminUpdateRoastery,
);

router.get(
  '/crops',
  orgAccessJwtMiddleware,
  requireCatalogueAdmin,
  validateRequest('danServices', { query: danServicesPaginationQuerySchema }),
  adminDanServices.adminListCrops,
);
router.put(
  '/crops/:id',
  orgAccessJwtMiddleware,
  requireCatalogueAdmin,
  validateRequest('danServices', {
    params: danServicesSlugIdParamSchema,
    body: adminDanServicesCropUpsertBodySchema,
  }),
  adminDanServices.adminUpsertCrop,
);
router.patch(
  '/crops/:id/status',
  orgAccessJwtMiddleware,
  requireCatalogueAdmin,
  validateRequest('danServices', {
    params: danServicesSlugIdParamSchema,
    body: isActivePatchBodySchema,
  }),
  adminDanServices.adminPatchCropStatus,
);
router.get(
  '/crops-page',
  orgAccessJwtMiddleware,
  requireCatalogueAdmin,
  adminDanServices.adminGetCropsPage,
);
router.put(
  '/crops-page',
  orgAccessJwtMiddleware,
  requireCatalogueAdmin,
  validateRequest('danServices', { body: adminDanServicesCropsPageBodySchema }),
  adminDanServices.adminUpdateCropsPage,
);

router.get(
  '/corners',
  orgAccessJwtMiddleware,
  requireCatalogueAdmin,
  validateRequest('danServices', { query: danServicesPaginationQuerySchema }),
  adminDanServices.adminListCorners,
);
router.put(
  '/corners/:id',
  orgAccessJwtMiddleware,
  requireCatalogueAdmin,
  validateRequest('danServices', {
    params: danServicesSlugIdParamSchema,
    body: adminDanServicesCornerUpsertBodySchema,
  }),
  adminDanServices.adminUpsertCorner,
);
router.patch(
  '/corners/:id/status',
  orgAccessJwtMiddleware,
  requireCatalogueAdmin,
  validateRequest('danServices', {
    params: danServicesSlugIdParamSchema,
    body: isActivePatchBodySchema,
  }),
  adminDanServices.adminPatchCornerStatus,
);

router.get(
  '/corner-choices',
  orgAccessJwtMiddleware,
  requireCatalogueAdmin,
  adminDanServices.adminListCornerChoices,
);
router.put(
  '/corner-choices/:id',
  orgAccessJwtMiddleware,
  requireCatalogueAdmin,
  validateRequest('danServices', {
    params: danServicesSlugIdParamSchema,
    body: adminDanServicesCornerChoiceUpsertBodySchema,
  }),
  adminDanServices.adminUpsertCornerChoice,
);
router.patch(
  '/corner-choices/:id/status',
  orgAccessJwtMiddleware,
  requireCatalogueAdmin,
  validateRequest('danServices', {
    params: danServicesSlugIdParamSchema,
    body: isActivePatchBodySchema,
  }),
  adminDanServices.adminPatchCornerChoiceStatus,
);

router.get(
  '/packages',
  orgAccessJwtMiddleware,
  requireCatalogueAdmin,
  validateRequest('danServices', { query: danServicesPaginationQuerySchema }),
  adminDanServices.adminListPackages,
);
router.put(
  '/packages/:id',
  orgAccessJwtMiddleware,
  requireCatalogueAdmin,
  validateRequest('danServices', {
    params: danServicesSlugIdParamSchema,
    body: adminDanServicesPackageUpsertBodySchema,
  }),
  adminDanServices.adminUpsertPackage,
);
router.patch(
  '/packages/:id/status',
  orgAccessJwtMiddleware,
  requireCatalogueAdmin,
  validateRequest('danServices', {
    params: danServicesSlugIdParamSchema,
    body: isActivePatchBodySchema,
  }),
  adminDanServices.adminPatchPackageStatus,
);

export default router;