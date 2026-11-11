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
import {
  getAdminBranchStock,
  putAdminBranchProductStock,
} from '../../controller/admin/stock/adminBranchStock.controller';
import { postAdminBranchPickupLookup } from '../../controller/admin/orders/adminOrderPickup.controller';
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
import {
  branchStockParamsSchema,
  branchStockProductParamsSchema,
  setBranchProductStockBodySchema,
} from '../../schema/stock/stock.schema';
import {
  adminBranchIdParamSchema,
  adminPickupLookupBodySchema,
} from '../../schema/orders/orders.schema';

const router = Router();

const requireBranchListReader = requireRoleMiddleware('ADMIN', 'MANAGER', 'EMPLOYEE');
const requireAdminOrManager = requireRoleMiddleware('ADMIN', 'MANAGER');
const requireStaffStockReader = requireRoleMiddleware('ADMIN', 'MANAGER', 'EMPLOYEE');

router.get('/', orgAccessJwtMiddleware, requireBranchListReader, getAdminBranches);

router.post(
  '/',
  orgAccessJwtMiddleware,
  requireOrganizationAdminMiddleware,
  validateRequest('branch', { body: createBranchBodySchema }),
  postAdminBranch,
);

router.post(
  '/:branchId/pickup/lookup',
  orgAccessJwtMiddleware,
  requireStaffStockReader,
  validateRequest('orders', {
    params: adminBranchIdParamSchema,
    body: adminPickupLookupBodySchema,
  }),
  postAdminBranchPickupLookup,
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

router.get(
  '/:branchId/stock',
  orgAccessJwtMiddleware,
  requireStaffStockReader,
  validateRequest('stock', { params: branchStockParamsSchema }),
  getAdminBranchStock,
);

router.put(
  '/:branchId/stock/:productId',
  orgAccessJwtMiddleware,
  requireAdminOrManager,
  validateRequest('stock', {
    params: branchStockProductParamsSchema,
    body: setBranchProductStockBodySchema,
  }),
  putAdminBranchProductStock,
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
  requireOrganizationAdminMiddleware,
  validateRequest('branch', { body: updateBranchBodySchema }),
  putAdminBranch,
);

export default router;
