import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';
import {
  BranchAcceptanceStatus,
  OrderStatus,
  PaymentStatus,
} from '@prisma/client-organization';

import type { StaffAuthorizationContext } from '../../../middleware/authorization/loadStaffAuthorization';
import { assertStaffCanAccessOrderBranch } from '../admin/orderAccess';
import { OrderError } from '../errors';
import { toAdminOrderPublic, type OrderAdminPublic } from '../orderDto';
import { parseOrderIdParam } from '../parseOrderId';
import { appendOrderStatusEvent } from './appendOrderStatusEvent';
import { ensureBranchAcceptanceDeadline } from './ensureBranchAcceptanceDeadline';
import { lockOrderForUpdateById } from './lockOrderForUpdate';
import { restoreOrderStockOnce } from './restoreOrderStockOnce';
import { restoreCupRewardOnce } from '../../cupRewards/restoreCupRewardOnce.service';
import { restoreLoyaltyRedemptionOnce } from '../../loyalty/restoreLoyaltyRedemptionOnce.service';
import { enqueueOrderCustomerNotification } from '../../notifications/enqueueOrderCustomerNotification.service';
import { ORDER_NOTIFICATION_EVENTS } from '../../notifications/orderNotificationEvents';
import { emitOrderSocketAfterCommit } from '../orderSocketAfterCommit';
import { ORDER_SOCKET_EVENTS } from '../../../sockets/orderSocketEvents';

export async function declineAdminOrder(input: {
  organizationPrisma: OrganizationPrismaClient;
  organizationId?: string;
  staff: StaffAuthorizationContext;
  orderIdParam: string;
  reason?: string | null;
  now?: Date;
}): Promise<{ order: OrderAdminPublic; changed: boolean }> {
  const now = input.now ?? new Date();
  const orderId = parseOrderIdParam(input.orderIdParam);
  const reason = input.reason?.trim() || 'Branch declined the order';

  const result = await input.organizationPrisma.$transaction(async (tx) => {
    let order = await lockOrderForUpdateById(tx, orderId);
    assertStaffCanAccessOrderBranch(input.staff, order.branchId);
    order = await ensureBranchAcceptanceDeadline(tx, order, now);

    if (order.branchAcceptanceStatus === BranchAcceptanceStatus.DECLINED) {
      return { order: toAdminOrderPublic(order, now), changed: false };
    }

    if (order.branchAcceptanceStatus === BranchAcceptanceStatus.TIMED_OUT) {
      throw new OrderError('ORDER_CANNOT_DECLINE', 409, 'Order already timed out');
    }
    if (order.status === OrderStatus.CANCELLED && order.branchAcceptanceStatus !== BranchAcceptanceStatus.AWAITING_RESPONSE) {
      throw new OrderError('ORDER_ALREADY_FINALIZED', 409, 'Order is already cancelled');
    }
    if (order.paymentStatus !== PaymentStatus.PAID) {
      throw new OrderError('ORDER_CANNOT_DECLINE', 400, 'Order cannot be declined in its current payment state');
    }
    if (order.branchAcceptanceStatus !== BranchAcceptanceStatus.AWAITING_RESPONSE) {
      throw new OrderError('ORDER_CANNOT_DECLINE', 409, 'Order cannot be declined in its current state');
    }

    const fromStatus = order.status;
    const updated = await tx.order.updateMany({
      where: {
        id: order.id,
        branchAcceptanceStatus: BranchAcceptanceStatus.AWAITING_RESPONSE,
      },
      data: {
        branchAcceptanceStatus: BranchAcceptanceStatus.DECLINED,
        branchDeclinedAt: now,
        status: OrderStatus.CANCELLED,
        cancelledAt: now,
        cancellationReason: reason,
      },
    });

    if (updated.count !== 1) {
      throw new OrderError('ORDER_CANNOT_DECLINE', 409, 'Order cannot be declined in its current state');
    }

    await appendOrderStatusEvent(tx, {
      orderId: order.id,
      fromStatus,
      toStatus: OrderStatus.CANCELLED,
      actorUserId: input.staff.userId,
      actorRoleKey: input.staff.roles[0] ?? null,
      note: reason,
    });

    await enqueueOrderCustomerNotification({
      db: tx,
      customerUserId: order.customerUserId,
      orderId: order.id,
      orderNumber: order.orderNumber,
      event: ORDER_NOTIFICATION_EVENTS.branchDeclined,
      now,
    });

    const reloaded = await lockOrderForUpdateById(tx, order.id);
    await restoreOrderStockOnce(tx, reloaded, now);
    await restoreLoyaltyRedemptionOnce(tx, reloaded, now);
    await restoreCupRewardOnce(tx, reloaded, now);

    const finalOrder = await lockOrderForUpdateById(tx, order.id);
    return {
      order: toAdminOrderPublic(finalOrder, now),
      changed: true,
      socket: {
        orderId: finalOrder.id,
        branchId: finalOrder.branchId,
        customerUserId: finalOrder.customerUserId,
        event: ORDER_SOCKET_EVENTS.branchDeclined,
      },
    };
  });

  if (result.changed && result.socket && input.organizationId) {
    emitOrderSocketAfterCommit({
      organizationId: input.organizationId,
      ...result.socket,
      occurredAt: now,
    });
  }

  return { order: result.order, changed: result.changed };
}
