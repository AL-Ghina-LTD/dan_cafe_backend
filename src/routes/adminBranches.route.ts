import { Router } from 'express';

import { orgAccessJwtMiddleware } from '../auth/jwt/orgAccessJwt.middleware';
import {
  requireOrganizationAdminMiddleware,
  requireRoleMiddleware,
} from '../auth/authorization/staffAuthorization.middleware';
import {
  getAdminBranchProducts,
  putAdminBranchProduct,
} from '../menu/branchProducts/adminBranchProducts.controller';
import {
  getAdminBranches,
  patchAdminBranchStatus,
  postAdminBranch,
  putAdminBranch,
} from '../branches/admin/adminBranches.controller';

const router = Router();

const requireAdminOrManager = requireRoleMiddleware('ADMIN', 'MANAGER');

router.get(
  '/',
  orgAccessJwtMiddleware,
  requireAdminOrManager,
  getAdminBranches,
);

router.post(
  '/',
  orgAccessJwtMiddleware,
  requireOrganizationAdminMiddleware,
  postAdminBranch,
);

router.get(
  '/:branchId/products',
  orgAccessJwtMiddleware,
  requireAdminOrManager,
  getAdminBranchProducts,
);

router.put(
  '/:branchId/products/:productId',
  orgAccessJwtMiddleware,
  requireAdminOrManager,
  putAdminBranchProduct,
);

router.patch(
  '/:id/status',
  orgAccessJwtMiddleware,
  requireOrganizationAdminMiddleware,
  patchAdminBranchStatus,
);

router.put(
  '/:id',
  orgAccessJwtMiddleware,
  requireAdminOrManager,
  putAdminBranch,
);

export default router;
