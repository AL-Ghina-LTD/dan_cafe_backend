import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';
import { OrderStatus, PaymentStatus } from '@prisma/client-organization';

import { assertCustomerSessionUser } from '../../auth/session/assertCustomerSessionUser';
import { OrderError } from '../errors';
import { toCustomerOrderPublic, type OrderCustomerPublic } from '../orderDto';
import { parseOrderIdParam } from '../parseOrderId';
import { appendOrderStatusEvent } from './appendOrderStatusEvent';
import { ensureBranchAcceptanceDeadline } from './ensureBranchAcceptanceDeadline';
import { isWithinDirectCancelWindow } from './orderLifecycleRules';
import { lockOrderForUpdateById } from './lockOrderForUpdate';
import { restoreOrderStockOnce } from './restoreOrderStockOnce';
import { restoreCupRewardOnce } from '../../cupRewards/restoreCupRewardOnce.service';
import { restoreLoyaltyRedemptionOnce } from '../../loyalty/restoreLoyaltyRedemptionOnce.service';

export async function cancelCustomerOrderDirect(input: {
  organizationPrisma: OrganizationPrismaClient;
  customerUserId: string;
  orderIdParam: string;
  reason?: string | null;
  now?: Date;
}): Promise<{ order: OrderCustomerPublic; changed: boolean }> {
  const now = input.now ?? new Date();
  const orderId = parseOrderIdParam(input.orderIdParam);
  const reason = input.reason?.trim() || 'Customer cancelled within direct cancellation window';

  return input.organizationPrisma.$transaction(async (tx) => {
    await assertCustomerSessionUser(tx, input.customerUserId, now);

    let order = await lockOrderForUpdateById(tx, orderId);
    if (order.customerUserId !== input.customerUserId) {
      throw new OrderError('ORDER_NOT_FOUND', 404, 'Order not found');
    }

    order = await ensureBranchAcceptanceDeadline(tx, order, now);

    if (order.status === OrderStatus.CANCELLED) {
      return { order: toCustomerOrderPublic(order, now), changed: false };
    }

    if (!isWithinDirectCancelWindow(order.createdAt, now)) {
      throw new OrderError(
        'ORDER_DIRECT_CANCELLATION_WINDOW_EXPIRED',
        400,
        'Direct cancellation is only available within 3 minutes of placing the order',
      );
    }

    if (order.paymentStatus !== PaymentStatus.PAID) {
      throw new OrderError('ORDER_CANNOT_CANCEL', 400, 'Order cannot be cancelled');
    }
    if (order.cancellationRequest) {
      throw new OrderError('ORDER_CANNOT_CANCEL', 409, 'Order cannot be directly cancelled');
    }

    const fromStatus = order.status;
    const updated = await tx.order.updateMany({
      where: {
        id: order.id,
        status: { not: OrderStatus.CANCELLED },
      },
      data: {
        status: OrderStatus.CANCELLED,
        cancelledAt: now,
        cancellationReason: reason,
      },
    });

    if (updated.count !== 1) {
      throw new OrderError('ORDER_CANNOT_CANCEL', 409, 'Order cannot be cancelled');
    }

    await appendOrderStatusEvent(tx, {
      orderId: order.id,
      fromStatus,
      toStatus: OrderStatus.CANCELLED,
      actorUserId: input.customerUserId,
      actorRoleKey: 'CUSTOMER',
      note: reason,
    });

    const reloaded = await lockOrderForUpdateById(tx, order.id);
    await restoreOrderStockOnce(tx, reloaded, now);
    await restoreLoyaltyRedemptionOnce(tx, reloaded, now);
    await restoreCupRewardOnce(tx, reloaded, now);

    const finalOrder = await lockOrderForUpdateById(tx, order.id);
    return { order: toCustomerOrderPublic(finalOrder, now), changed: true };
  });
}
