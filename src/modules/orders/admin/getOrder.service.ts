import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';
import { OrderStatus } from '@prisma/client-organization';

import type { StaffAuthorizationContext } from '../../../middleware/authorization/loadStaffAuthorization';
import { getOrderLoyaltyPointsEarned } from '../../loyalty/getOrderLoyaltyPointsEarned.service';
import { OrderError } from '../errors';
import { loadOrderDetailWithDeadlineEnforcement } from '../lifecycle/loadOrderWithDeadlineEnforcement';
import { toAdminOrderPublic, type OrderAdminPublic } from '../orderDto';
import { parseOrderIdParam } from '../parseOrderId';
import { assertStaffCanAccessOrderBranch } from './orderAccess';

export async function getAdminOrder(input: {
  organizationPrisma: OrganizationPrismaClient;
  organizationId?: string;
  staff: StaffAuthorizationContext;
  orderIdParam: string;
  now?: Date;
}): Promise<OrderAdminPublic> {
  const now = input.now ?? new Date();
  const orderId = parseOrderIdParam(input.orderIdParam);

  const order = await loadOrderDetailWithDeadlineEnforcement({
    organizationPrisma: input.organizationPrisma,
    organizationId: input.organizationId,
    orderId,
    now,
  });

  if (!order) {
    throw new OrderError('ORDER_NOT_FOUND', 404, 'Order not found');
  }

  assertStaffCanAccessOrderBranch(input.staff, order.branchId);

  let loyaltyPointsEarned: number | null = null;
  if (order.status === OrderStatus.COMPLETED) {
    loyaltyPointsEarned = await getOrderLoyaltyPointsEarned(input.organizationPrisma, order.id);
  }

  return toAdminOrderPublic(order, now, { loyaltyPointsEarned });
}
