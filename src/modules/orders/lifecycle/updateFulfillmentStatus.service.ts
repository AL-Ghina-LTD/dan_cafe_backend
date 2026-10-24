import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';
import {
  BranchAcceptanceStatus,
  OrderStatus,
} from '@prisma/client-organization';

import type { StaffAuthorizationContext } from '../../../middleware/authorization/loadStaffAuthorization';
import { assertStaffCanAccessOrderBranch } from '../admin/orderAccess';
import { OrderError } from '../errors';
import { toAdminOrderPublic, type OrderAdminPublic } from '../orderDto';
import { parseOrderIdParam } from '../parseOrderId';
import { appendOrderStatusEvent } from './appendOrderStatusEvent';
import { ensureBranchAcceptanceDeadline } from './ensureBranchAcceptanceDeadline';
import { lockOrderForUpdateById } from './lockOrderForUpdate';
import { processOrderLoyaltyEarn } from '../../loyalty/processOrderLoyaltyEarn.service';
import { processOrderCupStampEarn } from '../../cupRewards/processOrderCupStampEarn.service';
import { requiredFromStatusForFulfillmentTarget } from './orderLifecycleRules';

const FULFILLMENT_TARGET_STATUSES: ReadonlySet<OrderStatus> = new Set([
  OrderStatus.PREPARING,
  OrderStatus.READY,
  OrderStatus.COMPLETED,
]);

function fulfillmentNote(toStatus: OrderStatus): string {
  switch (toStatus) {
    case OrderStatus.PREPARING:
      return 'Start preparing order';
    case OrderStatus.READY:
      return 'Order ready for pickup';
    case OrderStatus.COMPLETED:
      return 'Order completed';
    default:
      return 'Fulfillment status updated';
  }
}

export async function updateAdminOrderFulfillmentStatus(input: {
  organizationPrisma: OrganizationPrismaClient;
  staff: StaffAuthorizationContext;
  orderIdParam: string;
  targetStatusRaw: unknown;
  now?: Date;
}): Promise<{ order: OrderAdminPublic; changed: boolean }> {
  const now = input.now ?? new Date();
  const orderId = parseOrderIdParam(input.orderIdParam);

  if (typeof input.targetStatusRaw !== 'string') {
    throw new OrderError('ORDER_VALIDATION_ERROR', 400, 'status is required');
  }

  const targetStatus = input.targetStatusRaw.trim().toUpperCase() as OrderStatus;
  if (!FULFILLMENT_TARGET_STATUSES.has(targetStatus)) {
    throw new OrderError(
      'ORDER_VALIDATION_ERROR',
      400,
      'status must be PREPARING, READY, or COMPLETED',
    );
  }

  const requiredFromStatus = requiredFromStatusForFulfillmentTarget(targetStatus);
  if (!requiredFromStatus) {
    throw new OrderError(
      'ORDER_INVALID_FULFILLMENT_TRANSITION',
      400,
      'Invalid fulfillment target status',
    );
  }

  return input.organizationPrisma.$transaction(async (tx) => {
    let order = await lockOrderForUpdateById(tx, orderId);
    assertStaffCanAccessOrderBranch(input.staff, order.branchId);
    order = await ensureBranchAcceptanceDeadline(tx, order, now);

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
        'Order branch intake must be accepted before fulfillment progress',
      );
    }
    if (order.status === targetStatus) {
      return { order: toAdminOrderPublic(order, now), changed: false };
    }

    if (order.status !== requiredFromStatus) {
      throw new OrderError(
        'ORDER_INVALID_FULFILLMENT_TRANSITION',
        409,
        `Order cannot transition from ${order.status} to ${targetStatus}`,
      );
    }

    const fromStatus = order.status;
    const updated = await tx.order.updateMany({
      where: {
        id: order.id,
        status: requiredFromStatus,
        branchAcceptanceStatus: BranchAcceptanceStatus.ACCEPTED,
      },
      data: {
        status: targetStatus,
      },
    });

    if (updated.count !== 1) {
      throw new OrderError(
        'ORDER_INVALID_FULFILLMENT_TRANSITION',
        409,
        'Order fulfillment state changed concurrently; refresh and retry',
      );
    }

    await appendOrderStatusEvent(tx, {
      orderId: order.id,
      fromStatus,
      toStatus: targetStatus,
      actorUserId: input.staff.userId,
      actorRoleKey: input.staff.roles[0] ?? null,
      note: fulfillmentNote(targetStatus),
    });

    let loyaltyPointsEarned: number | null = null;
    if (targetStatus === OrderStatus.COMPLETED) {
      const reloadedForCompletion = await lockOrderForUpdateById(tx, order.id);
      await processOrderCupStampEarn(tx, reloadedForCompletion, now);
      const loyaltyResult = await processOrderLoyaltyEarn(tx, reloadedForCompletion, now);
      loyaltyPointsEarned = loyaltyResult.pointsEarned;
    }

    const reloaded = await lockOrderForUpdateById(tx, order.id);
    return {
      order: toAdminOrderPublic(reloaded, now, {
        loyaltyPointsEarned,
      }),
      changed: true,
    };
  });
}
