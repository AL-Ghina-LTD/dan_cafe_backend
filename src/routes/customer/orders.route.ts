import { Router } from 'express';

import {
  getCustomerOrderById,
  getCustomerOrders,
  postCustomerOrder,
  postCustomerOrderCancel,
  postCustomerOrderCancellationRequest,
} from '../../controller/customer/orders/orders.controller';
import { orgAccessJwtMiddleware } from '../../middleware/auth/orgAccessJwt.middleware';
import { requireCustomerMiddleware } from '../../middleware/authorization/customerAuthorization.middleware';
import { validateRequest } from '../../middleware/validation/validate.middleware';
import {
  cancelOrderBodySchema,
  cancellationRequestBodySchema,
  createOrderBodySchema,
  listCustomerOrdersQuerySchema,
  orderIdParamSchema,
} from '../../schema/orders/orders.schema';

const router = Router();

router.post(
  '/',
  orgAccessJwtMiddleware,
  requireCustomerMiddleware,
  validateRequest('orders', { body: createOrderBodySchema }),
  postCustomerOrder,
);

router.get(
  '/',
  orgAccessJwtMiddleware,
  requireCustomerMiddleware,
  validateRequest('orders', { query: listCustomerOrdersQuerySchema }),
  getCustomerOrders,
);

router.get(
  '/:orderId',
  orgAccessJwtMiddleware,
  requireCustomerMiddleware,
  validateRequest('orders', { params: orderIdParamSchema }),
  getCustomerOrderById,
);

router.post(
  '/:orderId/cancel',
  orgAccessJwtMiddleware,
  requireCustomerMiddleware,
  validateRequest('orders', { params: orderIdParamSchema, body: cancelOrderBodySchema }),
  postCustomerOrderCancel,
);

router.post(
  '/:orderId/cancellation-request',
  orgAccessJwtMiddleware,
  requireCustomerMiddleware,
  validateRequest('orders', {
    params: orderIdParamSchema,
    body: cancellationRequestBodySchema,
  }),
  postCustomerOrderCancellationRequest,
);

export default router;
