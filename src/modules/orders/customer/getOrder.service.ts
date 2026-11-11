import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';

import { assertCustomerSessionUser } from '../../auth/session/assertCustomerSessionUser';
import { OrderError } from '../errors';
import { loadOrderDetailWithDeadlineEnforcement } from '../lifecycle/loadOrderWithDeadlineEnforcement';
import { lockOrderForUpdateById } from '../lifecycle/lockOrderForUpdate';
import { ensureOrderPickupQrInTransaction } from '../pickup/ensureOrderPickupQr.service';
import { toCustomerOrderPublic, type OrderCustomerPublic } from '../orderDto';
import { parseOrderIdParam } from '../parseOrderId';

export async function getCustomerOrder(input: {
  organizationPrisma: OrganizationPrismaClient;
  organizationId?: string;
  customerUserId: string;
  orderIdParam: string;
  now?: Date;
}): Promise<OrderCustomerPublic> {
  const now = input.now ?? new Date();
  const orderId = parseOrderIdParam(input.orderIdParam);

  await input.organizationPrisma.$transaction(async (tx) => {
    await assertCustomerSessionUser(tx, input.customerUserId, now);
  });

  await input.organizationPrisma.$transaction(async (tx) => {
    const locked = await lockOrderForUpdateById(tx, orderId);
    if (locked.customerUserId !== input.customerUserId) {
      throw new OrderError('ORDER_NOT_FOUND', 404, 'Order not found');
    }
    await ensureOrderPickupQrInTransaction(tx, locked);
  });

  const order = await loadOrderDetailWithDeadlineEnforcement({
    organizationPrisma: input.organizationPrisma,
    organizationId: input.organizationId,
    orderId,
    now,
  });

  if (order.customerUserId !== input.customerUserId) {
    throw new OrderError('ORDER_NOT_FOUND', 404, 'Order not found');
  }

  return toCustomerOrderPublic(order, now);
}
