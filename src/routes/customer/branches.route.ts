import { Router } from 'express';

import {
  getBranchById,
  getBranchBestSellingProducts,
  getBranchLatestProducts,
  getBranchMenu,
  getBranchMenuCategories,
  getBranches,
} from '../../controller/customer/branches/branches.controller';
import { optionalOrgAccessJwtMiddleware } from '../../middleware/auth/optionalOrgAccessJwt.middleware';
import { optionalCustomerMiddleware } from '../../middleware/authorization/optionalCustomerAuthorization.middleware';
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
const optionalCustomerAuthChain = [
  optionalOrgAccessJwtMiddleware,
  optionalCustomerMiddleware,
] as const;

router.get('/:branchId/menu/categories', getBranchMenuCategories);
router.get(
  '/:branchId/menu',
  ...optionalCustomerAuthChain,
  validateRequest('branch', { query: customerBranchMenuQuerySchema }),
  getBranchMenu,
);
router.get(
  '/:branchId/products/latest',
  ...optionalCustomerAuthChain,
  getBranchLatestProducts,
);
router.get(
  '/:branchId/products/best-selling',
  ...optionalCustomerAuthChain,
  validateRequest('branch', { query: customerBranchBestSellingQuerySchema }),
  getBranchBestSellingProducts,
);
router.get('/:id', getBranchById);

export default router;
