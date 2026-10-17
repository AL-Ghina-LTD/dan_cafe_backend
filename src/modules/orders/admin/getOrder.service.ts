import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';

import type { StaffAuthorizationContext } from '../../../middleware/authorization/loadStaffAuthorization';
import { OrderError } from '../errors';
import { loadOrderDetailWithDeadlineEnforcement } from '../lifecycle/loadOrderWithDeadlineEnforcement';
import { toAdminOrderPublic, type OrderAdminPublic } from '../orderDto';
import { parseOrderIdParam } from '../parseOrderId';
import { assertStaffCanAccessOrderBranch } from './orderAccess';

export async function getAdminOrder(input: {
  organizationPrisma: OrganizationPrismaClient;
  staff: StaffAuthorizationContext;
  orderIdParam: string;
  now?: Date;
}): Promise<OrderAdminPublic> {
  const now = input.now ?? new Date();
  const orderId = parseOrderIdParam(input.orderIdParam);

  const order = await loadOrderDetailWithDeadlineEnforcement({
    organizationPrisma: input.organizationPrisma,
    orderId,
    now,
  });

  if (!order) {
    throw new OrderError('ORDER_NOT_FOUND', 404, 'Order not found');
  }

  assertStaffCanAccessOrderBranch(input.staff, order.branchId);

  return toAdminOrderPublic(order, now);
}
