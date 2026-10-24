import { Router } from 'express';

import {
  getCustomerLoyalty,
  getCustomerLoyaltyTransactions,
} from '../../controller/customer/loyalty/loyalty.controller';
import { orgAccessJwtMiddleware } from '../../middleware/auth/orgAccessJwt.middleware';
import { requireCustomerMiddleware } from '../../middleware/authorization/customerAuthorization.middleware';
import { validateRequest } from '../../middleware/validation/validate.middleware';
import { listCustomerLoyaltyTransactionsQuerySchema } from '../../schema/loyalty/loyalty.schema';

const router = Router();

router.get(
  '/',
  orgAccessJwtMiddleware,
  requireCustomerMiddleware,
  getCustomerLoyalty,
);

router.get(
  '/transactions',
  orgAccessJwtMiddleware,
  requireCustomerMiddleware,
  validateRequest('loyalty', { query: listCustomerLoyaltyTransactionsQuerySchema }),
  getCustomerLoyaltyTransactions,
);

export default router;
