import { Router } from 'express';

import { getCustomerCupRewards } from '../../controller/customer/cupRewards/cupRewards.controller';
import { orgAccessJwtMiddleware } from '../../middleware/auth/orgAccessJwt.middleware';
import { requireCustomerMiddleware } from '../../middleware/authorization/customerAuthorization.middleware';

const router = Router();

router.get('/', orgAccessJwtMiddleware, requireCustomerMiddleware, getCustomerCupRewards);

export default router;
