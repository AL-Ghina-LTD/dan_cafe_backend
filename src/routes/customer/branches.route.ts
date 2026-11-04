import { Router } from 'express';

import {
  getBranchById,
  getBranchBestSellingProducts,
  getBranchLatestProducts,
  getBranchMenu,
  getBranchMenuCategories,
  getBranches,
} from '../../controller/customer/branches/branches.controller';
import { validateRequest } from '../../middleware/validation/validate.middleware';
import { listCustomerBranchesQuerySchema } from '../../schema/branches/branches.schema';
import { customerBranchBestSellingQuerySchema } from '../../schema/menu/customerBranchProducts.schema';
import { customerBranchMenuQuerySchema } from '../../schema/menu/customerBranchMenu.schema';

const router = Router();

router.get(
  '/',
  validateRequest('branch', { query: listCustomerBranchesQuerySchema }),
  getBranches,
);
router.get('/:branchId/menu/categories', getBranchMenuCategories);
router.get(
  '/:branchId/menu',
  validateRequest('branch', { query: customerBranchMenuQuerySchema }),
  getBranchMenu,
);
router.get('/:branchId/products/latest', getBranchLatestProducts);
router.get(
  '/:branchId/products/best-selling',
  validateRequest('branch', { query: customerBranchBestSellingQuerySchema }),
  getBranchBestSellingProducts,
);
router.get('/:id', getBranchById);

export default router;
