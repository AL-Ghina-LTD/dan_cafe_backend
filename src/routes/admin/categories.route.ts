import { Router } from 'express';

import {
  getAdminCategories,
  patchAdminCategoryStatus,
  postAdminCategory,
  putAdminCategory,
} from '../../controller/admin/menu/categories/adminCategories.controller';
import { orgAccessJwtMiddleware } from '../../middleware/auth/orgAccessJwt.middleware';
import {
  requireOrganizationAdminMiddleware,
  requireRoleMiddleware,
} from '../../middleware/authorization/staffAuthorization.middleware';
import { validateRequest } from '../../middleware/validation/validate.middleware';
import {
  categoryListQuerySchema,
  createCategoryBodySchema,
  updateCategoryBodySchema,
} from '../../schema/menu/category.schema';
import { isActivePatchBodySchema } from '../../schema/menu/shared.schema';

const router = Router();
const requireMenuRead = requireRoleMiddleware('ADMIN', 'MANAGER');

router.get(
  '/',
  orgAccessJwtMiddleware,
  requireMenuRead,
  validateRequest('menu', { query: categoryListQuerySchema }),
  getAdminCategories,
);
router.post(
  '/',
  orgAccessJwtMiddleware,
  requireOrganizationAdminMiddleware,
  validateRequest('menu', { body: createCategoryBodySchema }),
  postAdminCategory,
);
router.patch(
  '/:id/status',
  orgAccessJwtMiddleware,
  requireOrganizationAdminMiddleware,
  validateRequest('menu', { body: isActivePatchBodySchema }),
  patchAdminCategoryStatus,
);
router.put(
  '/:id',
  orgAccessJwtMiddleware,
  requireOrganizationAdminMiddleware,
  validateRequest('menu', { body: updateCategoryBodySchema }),
  putAdminCategory,
);

export default router;
