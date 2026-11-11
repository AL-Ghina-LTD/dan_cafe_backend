import { Router } from 'express';

import {
  deleteAdminOrderById,
  getAdminOrderById,
  getAdminOrders,
  postAdminOrderAccept,
  postAdminOrderCancellationApprove,
  postAdminOrderCancellationReject,
  postAdminOrderDecline,
  patchAdminOrderFulfillmentStatus,
} from '../../controller/admin/orders/adminOrders.controller';
import { postAdminOrderConfirmPickup } from '../../controller/admin/orders/adminOrderPickup.controller';
import { orgAccessJwtMiddleware } from '../../middleware/auth/orgAccessJwt.middleware';
import { requireRoleMiddleware } from '../../middleware/authorization/staffAuthorization.middleware';
import { validateRequest } from '../../middleware/validation/validate.middleware';
import {
  cancellationReviewBodySchema,
  declineOrderBodySchema,
  fulfillmentStatusBodySchema,
  confirmOrderPickupBodySchema,
  listAdminOrdersQuerySchema,
  orderIdParamSchema,
} from '../../schema/orders/orders.schema';

const router = Router();

const requireStaffOrderReader = requireRoleMiddleware('ADMIN', 'MANAGER', 'EMPLOYEE');
const requireStaffBranchResponder = requireRoleMiddleware('ADMIN', 'MANAGER', 'EMPLOYEE');
const requireStaffCancellationReviewer = requireRoleMiddleware('ADMIN', 'MANAGER');
const requireOrganizationAdmin = requireRoleMiddleware('ADMIN');

router.get(
  '/',
  orgAccessJwtMiddleware,
  requireStaffOrderReader,
  validateRequest('orders', { query: listAdminOrdersQuerySchema }),
  getAdminOrders,
);

router.get(
  '/:orderId',
  orgAccessJwtMiddleware,
  requireStaffOrderReader,
  validateRequest('orders', { params: orderIdParamSchema }),
  getAdminOrderById,
);

router.delete(
  '/:orderId',
  orgAccessJwtMiddleware,
  requireOrganizationAdmin,
  validateRequest('orders', { params: orderIdParamSchema }),
  deleteAdminOrderById,
);

router.post(
  '/:orderId/accept',
  orgAccessJwtMiddleware,
  requireStaffBranchResponder,
  validateRequest('orders', { params: orderIdParamSchema }),
  postAdminOrderAccept,
);

router.post(
  '/:orderId/decline',
  orgAccessJwtMiddleware,
  requireStaffBranchResponder,
  validateRequest('orders', { params: orderIdParamSchema, body: declineOrderBodySchema }),
  postAdminOrderDecline,
);

router.post(
  '/:orderId/confirm-pickup',
  orgAccessJwtMiddleware,
  requireStaffBranchResponder,
  validateRequest('orders', {
    params: orderIdParamSchema,
    body: confirmOrderPickupBodySchema,
  }),
  postAdminOrderConfirmPickup,
);

router.patch(
  '/:orderId/status',
  orgAccessJwtMiddleware,
  requireStaffBranchResponder,
  validateRequest('orders', {
    params: orderIdParamSchema,
    body: fulfillmentStatusBodySchema,
  }),
  patchAdminOrderFulfillmentStatus,
);

router.post(
  '/:orderId/cancellation-request/approve',
  orgAccessJwtMiddleware,
  requireStaffCancellationReviewer,
  validateRequest('orders', {
    params: orderIdParamSchema,
    body: cancellationReviewBodySchema,
  }),
  postAdminOrderCancellationApprove,
);

router.post(
  '/:orderId/cancellation-request/reject',
  orgAccessJwtMiddleware,
  requireStaffCancellationReviewer,
  validateRequest('orders', {
    params: orderIdParamSchema,
    body: cancellationReviewBodySchema,
  }),
  postAdminOrderCancellationReject,
);

export default router;
