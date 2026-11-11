import {
  BranchAcceptanceStatus,
  OrderStatus,
  PaymentStatus,
  type Prisma,
} from '@prisma/client-organization';

import { appendOrderStatusEvent } from './appendOrderStatusEvent';
import { ORDER_LIFECYCLE_SYSTEM_ACTOR_ROLE } from './constants';
import { orderDetailInclude } from '../orderInclude';
import type { LockedOrder } from './lockOrderForUpdate';
import { restoreOrderStockOnce } from './restoreOrderStockOnce';
import { restoreCupRewardOnce } from '../../cupRewards/restoreCupRewardOnce.service';
import { restoreLoyaltyRedemptionOnce } from '../../loyalty/restoreLoyaltyRedemptionOnce.service';
import { enqueueOrderCustomerNotification } from '../../notifications/enqueueOrderCustomerNotification.service';
import { ORDER_NOTIFICATION_EVENTS } from '../../notifications/orderNotificationEvents';

/**
 * Lazy timeout: if branch intake deadline passed, finalize TIMED_OUT + CANCELLED and restore stock once.
 * Caller must hold a row lock on the order (FOR UPDATE).
 */
export async function ensureBranchAcceptanceDeadline(
  tx: Prisma.TransactionClient,
  order: LockedOrder,
  now: Date,
): Promise<LockedOrder> {
  if (
    order.paymentStatus !== PaymentStatus.PAID ||
    order.branchAcceptanceStatus !== BranchAcceptanceStatus.AWAITING_RESPONSE ||
    !order.branchResponseDeadlineAt ||
    order.branchResponseDeadlineAt > now
  ) {
    return order;
  }

  const updated = await tx.order.updateMany({
    where: {
      id: order.id,
      branchAcceptanceStatus: BranchAcceptanceStatus.AWAITING_RESPONSE,
      branchResponseDeadlineAt: { lte: now },
    },
    data: {
      branchAcceptanceStatus: BranchAcceptanceStatus.TIMED_OUT,
      status: OrderStatus.CANCELLED,
      branchResponseMissedAt: now,
      cancelledAt: now,
      cancellationReason: 'Branch did not respond within the acceptance window',
    },
  });

  if (updated.count !== 1) {
    const reloaded = await tx.order.findUnique({
      where: { id: order.id },
      include: orderDetailInclude,
    });
    return reloaded ?? order;
  }

  await appendOrderStatusEvent(tx, {
    orderId: order.id,
    fromStatus: order.status,
    toStatus: OrderStatus.CANCELLED,
    actorRoleKey: ORDER_LIFECYCLE_SYSTEM_ACTOR_ROLE,
    note: 'Branch acceptance window timed out',
  });

  await enqueueOrderCustomerNotification({
    db: tx,
    customerUserId: order.customerUserId,
    orderId: order.id,
    orderNumber: order.orderNumber,
    event: ORDER_NOTIFICATION_EVENTS.branchTimeout,
    now,
  });

  const withItems = { ...order, status: OrderStatus.CANCELLED, stockRestoredAt: order.stockRestoredAt };
  await restoreOrderStockOnce(tx, withItems, now);
  await restoreLoyaltyRedemptionOnce(tx, withItems, now);
  await restoreCupRewardOnce(tx, withItems, now);

  const reloaded = await tx.order.findUnique({
    where: { id: order.id },
    include: orderDetailInclude,
  });

  return reloaded ?? order;
}
