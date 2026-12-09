import { Router } from 'express';

import {
  deleteCustomerFavourite,
  getCustomerFavourites,
  postCustomerFavourite,
} from '../../controller/customer/favourites/favourites.controller';
import { orgAccessJwtMiddleware } from '../../middleware/auth/orgAccessJwt.middleware';
import { requireCustomerMiddleware } from '../../middleware/authorization/customerAuthorization.middleware';
import { validateRequest } from '../../middleware/validation/validate.middleware';
import {
  addCustomerFavouriteBodySchema,
  listCustomerFavouritesQuerySchema,
} from '../../schema/favourites/customerFavourites.schema';

const router = Router();

router.get(
  '/',
  orgAccessJwtMiddleware,
  requireCustomerMiddleware,
  validateRequest('favourites', { query: listCustomerFavouritesQuerySchema }),
  getCustomerFavourites,
);

router.post(
  '/',
  orgAccessJwtMiddleware,
  requireCustomerMiddleware,
  validateRequest('favourites', { body: addCustomerFavouriteBodySchema }),
  postCustomerFavourite,
);

router.delete(
  '/:productId',
  orgAccessJwtMiddleware,
  requireCustomerMiddleware,
  deleteCustomerFavourite,
);

export default router;