import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';
import {
  CancellationRequestStatus,
  OrderStatus,
  PaymentStatus,
} from '@prisma/client-organization';

import type { StaffAuthorizationContext } from '../../../middleware/authorization/loadStaffAuthorization';
import { ORGANIZATION_ROLE_KEYS } from '../../auth/roles/organizationRoleKeys';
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
import {
  CANCELLATION_SOURCE,
  CANCELLED_BY_ACTOR,
} from '../../../sockets/orderCancellationSocketMeta';

export function assertStaffCanReviewCancellation(
  staff: StaffAuthorizationContext,
  branchId: string,
): void {
  if (staff.roles.includes(ORGANIZATION_ROLE_KEYS.EMPLOYEE)) {
    throw new OrderError(
      'CANCELLATION_REVIEW_FORBIDDEN',
      403,
      'Employees cannot review cancellation requests',
    );
  }
  assertStaffCanAccessOrderBranch(staff, branchId);
}

export async function approveAdminOrderCancellationRequest(input: {
  organizationPrisma: OrganizationPrismaClient;
  organizationId?: string;
  staff: StaffAuthorizationContext;
  orderIdParam: string;
  reviewNote?: string | null;
  now?: Date;
}): Promise<{ order: OrderAdminPublic; changed: boolean }> {
  const now = input.now ?? new Date();
  const orderId = parseOrderIdParam(input.orderIdParam);

  const result = await input.organizationPrisma.$transaction(async (tx) => {
    let order = await lockOrderForUpdateById(tx, orderId);
    assertStaffCanReviewCancellation(input.staff, order.branchId);
    order = await ensureBranchAcceptanceDeadline(tx, order, now);

    const request = order.cancellationRequest;
    if (!request) {
      throw new OrderError('CANCELLATION_REQUEST_NOT_FOUND', 404, 'No cancellation request for this order');
    }
    if (request.status === CancellationRequestStatus.APPROVED) {
      return { order: toAdminOrderPublic(order, now), changed: false };
    }
    if (request.status !== CancellationRequestStatus.PENDING) {
      throw new OrderError('CANCELLATION_REQUEST_NOT_PENDING', 409, 'Cancellation request is not pending');
    }

    const requestUpdated = await tx.orderCancellationRequest.updateMany({
      where: { id: request.id, status: CancellationRequestStatus.PENDING },
      data: {
        status: CancellationRequestStatus.APPROVED,
        reviewedByUserId: input.staff.userId,
        reviewedAt: now,
        reviewNote: input.reviewNote?.trim() || null,
      },
    });
    if (requestUpdated.count !== 1) {
      throw new OrderError('CANCELLATION_REQUEST_NOT_PENDING', 409, 'Cancellation request is not pending');
    }

    let orderCancelledNow = false;
    if (order.status !== OrderStatus.CANCELLED) {
      const fromStatus = order.status;
      const orderUpdated = await tx.order.updateMany({
        where: { id: order.id, status: { not: OrderStatus.CANCELLED } },
        data: {
          status: OrderStatus.CANCELLED,
          cancelledAt: now,
          cancellationReason: request.requestedReason ?? 'Cancellation request approved',
        },
      });
      if (orderUpdated.count === 1) {
        orderCancelledNow = true;
        await appendOrderStatusEvent(tx, {
          orderId: order.id,
          fromStatus,
          toStatus: OrderStatus.CANCELLED,
          actorUserId: input.staff.userId,
          actorRoleKey: input.staff.roles[0] ?? null,
          note: input.reviewNote?.trim() || 'Cancellation request approved',
        });
        await enqueueOrderCustomerNotification({
          db: tx,
          customerUserId: order.customerUserId,
          orderId: order.id,
          orderNumber: order.orderNumber,
          event: ORDER_NOTIFICATION_EVENTS.cancelled,
          now,
        });
      }
    }

    const reloaded = await lockOrderForUpdateById(tx, order.id);
    if (reloaded.paymentStatus === PaymentStatus.PAID) {
      await restoreOrderStockOnce(tx, reloaded, now);
      await restoreLoyaltyRedemptionOnce(tx, reloaded, now);
      await restoreCupRewardOnce(tx, reloaded, now);
    }

    const finalOrder = await lockOrderForUpdateById(tx, order.id);
    return {
      order: toAdminOrderPublic(finalOrder, now),
      changed: true,
      socket: orderCancelledNow
        ? {
            orderId: finalOrder.id,
            branchId: finalOrder.branchId,
            customerUserId: finalOrder.customerUserId,
            event: ORDER_SOCKET_EVENTS.cancelled,
          }
        : undefined,
    };
  });

  if (result.changed && result.socket && input.organizationId) {
    emitOrderSocketAfterCommit({
      organizationId: input.organizationId,
      ...result.socket,
      occurredAt: now,
      orderNumber: result.order.orderNumber,
      cancelledByActor: CANCELLED_BY_ACTOR.staff,
      cancellationSource: CANCELLATION_SOURCE.approvedCustomerRequest,
    });
  }

  return { order: result.order, changed: result.changed };
}
