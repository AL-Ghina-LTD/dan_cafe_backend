import { Router } from 'express';

import {
  getAdminBranches,
  patchAdminBranchStatus,
  postAdminBranch,
  putAdminBranch,
} from '../../controller/admin/branches/adminBranches.controller';
import {
  getAdminBranchProducts,
  putAdminBranchProduct,
} from '../../controller/admin/menu/branchProducts/adminBranchProducts.controller';
import { orgAccessJwtMiddleware } from '../../middleware/auth/orgAccessJwt.middleware';
import {
  requireOrganizationAdminMiddleware,
  requireRoleMiddleware,
} from '../../middleware/authorization/staffAuthorization.middleware';
import { validateRequest } from '../../middleware/validation/validate.middleware';
import {
  createBranchBodySchema,
  patchBranchStatusBodySchema,
  updateBranchBodySchema,
} from '../../schema/branches/branches.schema';
import { upsertBranchProductBodySchema } from '../../schema/menu/branchProduct.schema';

const router = Router();

const requireAdminOrManager = requireRoleMiddleware('ADMIN', 'MANAGER');

router.get('/', orgAccessJwtMiddleware, requireAdminOrManager, getAdminBranches);

router.post(
  '/',
  orgAccessJwtMiddleware,
  requireOrganizationAdminMiddleware,
  validateRequest('branch', { body: createBranchBodySchema }),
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
  validateRequest('menu', { body: upsertBranchProductBodySchema }),
  putAdminBranchProduct,
);

router.patch(
  '/:id/status',
  orgAccessJwtMiddleware,
  requireOrganizationAdminMiddleware,
  validateRequest('branch', { body: patchBranchStatusBodySchema }),
  patchAdminBranchStatus,
);

router.put(
  '/:id',
  orgAccessJwtMiddleware,
  requireAdminOrManager,
  validateRequest('branch', { body: updateBranchBodySchema }),
  putAdminBranch,
);

export default router;
