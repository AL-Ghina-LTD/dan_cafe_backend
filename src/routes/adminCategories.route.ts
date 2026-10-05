import { Router } from 'express';

import { orgAccessJwtMiddleware } from '../auth/jwt/orgAccessJwt.middleware';
import {
  requireOrganizationAdminMiddleware,
  requireRoleMiddleware,
} from '../auth/authorization/staffAuthorization.middleware';
import {
  getAdminCategories,
  patchAdminCategoryStatus,
  postAdminCategory,
  putAdminCategory,
} from '../menu/categories/adminCategories.controller';

const router = Router();
const requireMenuRead = requireRoleMiddleware('ADMIN', 'MANAGER');

router.get('/', orgAccessJwtMiddleware, requireMenuRead, getAdminCategories);
router.post('/', orgAccessJwtMiddleware, requireOrganizationAdminMiddleware, postAdminCategory);
router.patch(
  '/:id/status',
  orgAccessJwtMiddleware,
  requireOrganizationAdminMiddleware,
  patchAdminCategoryStatus,
);
router.put('/:id', orgAccessJwtMiddleware, requireOrganizationAdminMiddleware, putAdminCategory);

export default router;
