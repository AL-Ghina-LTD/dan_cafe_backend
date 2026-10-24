import { Router } from 'express';

import {
  getBranchById,
  getBranchLatestProducts,
  getBranchMenu,
  getBranches,
} from '../../controller/customer/branches/branches.controller';
import { validateRequest } from '../../middleware/validation/validate.middleware';
import { listCustomerBranchesQuerySchema } from '../../schema/branches/branches.schema';

const router = Router();

router.get(
  '/',
  validateRequest('branch', { query: listCustomerBranchesQuerySchema }),
  getBranches,
);
router.get('/:branchId/menu', getBranchMenu);
router.get('/:branchId/products/latest', getBranchLatestProducts);
router.get('/:id', getBranchById);

export default router;
