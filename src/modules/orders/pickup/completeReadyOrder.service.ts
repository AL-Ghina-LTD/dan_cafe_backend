import type { Prisma } from '@prisma/client-organization';
import {
  BranchAcceptanceStatus,
  OrderStatus,
} from '@prisma/client-organization';

import type { StaffAuthorizationContext } from '../../../middleware/authorization/loadStaffAuthorization';
import { processOrderCupStampEarn } from '../../cupRewards/processOrderCupStampEarn.service';
import { processOrderLoyaltyEarn } from '../../loyalty/processOrderLoyaltyEarn.service';
import { OrderError } from '../errors';
import type { OrderDetailRow } from '../orderDto';
import { appendOrderStatusEvent } from '../lifecycle/appendOrderStatusEvent';
import { lockOrderForUpdateById } from '../lifecycle/lockOrderForUpdate';
import { hashPickupQrToken, normalizePickupQrToken } from './pickupQrToken';
import { enqueueOrderCustomerNotification } from '../../notifications/enqueueOrderCustomerNotification.service';
import { ORDER_NOTIFICATION_EVENTS } from '../../notifications/orderNotificationEvents';

export async function completeReadyOrderInTransaction(
  tx: Prisma.TransactionClient,
  input: {
    orderId: string;
    staff: StaffAuthorizationContext;
    now: Date;
    pickupQrTokenRaw?: unknown;
    statusNote?: string;
  },
): Promise<{ order: OrderDetailRow; loyaltyPointsEarned: number | null }> {
  let order = await lockOrderForUpdateById(tx, input.orderId);

  if (order.status === OrderStatus.COMPLETED) {
    throw new OrderError('ORDER_ALREADY_COMPLETED', 409, 'Order is already completed');
  }
  if (order.status === OrderStatus.CANCELLED) {
    throw new OrderError('ORDER_ALREADY_FINALIZED', 409, 'Order is already cancelled');
  }
  if (order.branchAcceptanceStatus !== BranchAcceptanceStatus.ACCEPTED) {
    throw new OrderError(
      'ORDER_INVALID_FULFILLMENT_TRANSITION',
      409,
      'Order branch intake must be accepted before pickup',
    );
  }
  if (order.status !== OrderStatus.READY) {
    throw new OrderError(
      'ORDER_NOT_READY_FOR_PICKUP',
      409,
      'Order is not ready for pickup',
    );
  }

  if (input.pickupQrTokenRaw !== undefined && input.pickupQrTokenRaw !== null) {
    const token = normalizePickupQrToken(input.pickupQrTokenRaw);
    if (order.pickupQrConsumedAt) {
      throw new OrderError(
        'ORDER_PICKUP_QR_ALREADY_USED',
        409,
        'Pickup QR code has already been used',
      );
    }
    const tokenHash = hashPickupQrToken(token);
    if (!order.pickupQrTokenHash || order.pickupQrTokenHash !== tokenHash) {
      throw new OrderError('ORDER_PICKUP_QR_INVALID', 400, 'Pickup QR code does not match this order');
    }
  }

  const fromStatus = order.status;
  const updated = await tx.order.updateMany({
    where: {
      id: order.id,
      status: OrderStatus.READY,
      branchAcceptanceStatus: BranchAcceptanceStatus.ACCEPTED,
      pickupQrConsumedAt: null,
    },
    data: {
      status: OrderStatus.COMPLETED,
      pickupQrConsumedAt: input.now,
    },
  });

  if (updated.count !== 1) {
    const reloaded = await lockOrderForUpdateById(tx, order.id);
    if (reloaded.status === OrderStatus.COMPLETED) {
      throw new OrderError('ORDER_ALREADY_COMPLETED', 409, 'Order is already completed');
    }
    if (reloaded.pickupQrConsumedAt) {
      throw new OrderError(
        'ORDER_PICKUP_QR_ALREADY_USED',
        409,
        'Pickup QR code has already been used',
      );
    }
    throw new OrderError(
      'ORDER_INVALID_FULFILLMENT_TRANSITION',
      409,
      'Order pickup state changed concurrently; refresh and retry',
    );
  }

  await appendOrderStatusEvent(tx, {
    orderId: order.id,
    fromStatus,
    toStatus: OrderStatus.COMPLETED,
    actorUserId: input.staff.userId,
    actorRoleKey: input.staff.roles[0] ?? null,
    note: input.statusNote ?? 'Order picked up',
  });

  await enqueueOrderCustomerNotification({
    db: tx,
    customerUserId: order.customerUserId,
    orderId: order.id,
    orderNumber: order.orderNumber,
    event: ORDER_NOTIFICATION_EVENTS.completed,
    now: input.now,
  });

  const reloadedForCompletion = await lockOrderForUpdateById(tx, order.id);
  await processOrderCupStampEarn(tx, reloadedForCompletion, input.now);
  const loyaltyResult = await processOrderLoyaltyEarn(tx, reloadedForCompletion, input.now);

  const finalOrder = await lockOrderForUpdateById(tx, order.id);
  return { order: finalOrder, loyaltyPointsEarned: loyaltyResult.pointsEarned };
}
