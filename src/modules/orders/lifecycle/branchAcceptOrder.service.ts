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
import { enqueueOrderCustomerNotification } from '../../notifications/enqueueOrderCustomerNotification.service';
import { ORDER_NOTIFICATION_EVENTS } from '../../notifications/orderNotificationEvents';
import { emitOrderSocketAfterCommit } from '../orderSocketAfterCommit';
import { ORDER_SOCKET_EVENTS } from '../../../sockets/orderSocketEvents';

export async function acceptAdminOrder(input: {
  organizationPrisma: OrganizationPrismaClient;
  organizationId?: string;
  staff: StaffAuthorizationContext;
  orderIdParam: string;
  now?: Date;
}): Promise<{ order: OrderAdminPublic; changed: boolean }> {
  const now = input.now ?? new Date();
  const orderId = parseOrderIdParam(input.orderIdParam);

  const result = await input.organizationPrisma.$transaction(async (tx) => {
    let order = await lockOrderForUpdateById(tx, orderId);
    assertStaffCanAccessOrderBranch(input.staff, order.branchId);
    order = await ensureBranchAcceptanceDeadline(tx, order, now);

    if (order.branchAcceptanceStatus === BranchAcceptanceStatus.ACCEPTED) {
      return { order: toAdminOrderPublic(order, now), changed: false };
    }

    if (order.paymentStatus !== PaymentStatus.PAID) {
      throw new OrderError('ORDER_CANNOT_ACCEPT', 400, 'Order cannot be accepted in its current payment state');
    }
    if (order.status === OrderStatus.CANCELLED) {
      throw new OrderError('ORDER_ALREADY_FINALIZED', 409, 'Order is already cancelled');
    }
    if (
      order.branchAcceptanceStatus === BranchAcceptanceStatus.TIMED_OUT ||
      order.branchAcceptanceStatus === BranchAcceptanceStatus.DECLINED
    ) {
      throw new OrderError('ORDER_CANNOT_ACCEPT', 409, 'Order branch response is already finalized');
    }
    if (order.branchAcceptanceStatus !== BranchAcceptanceStatus.AWAITING_RESPONSE) {
      throw new OrderError('ORDER_CANNOT_ACCEPT', 409, 'Order cannot be accepted in its current state');
    }
    if (order.branchResponseDeadlineAt && order.branchResponseDeadlineAt <= now) {
      throw new OrderError('ORDER_BRANCH_RESPONSE_EXPIRED', 409, 'Branch acceptance window has expired');
    }

    const fromStatus = order.status;
    const updated = await tx.order.updateMany({
      where: {
        id: order.id,
        branchAcceptanceStatus: BranchAcceptanceStatus.AWAITING_RESPONSE,
        status: { not: OrderStatus.CANCELLED },
      },
      data: {
        branchAcceptanceStatus: BranchAcceptanceStatus.ACCEPTED,
        branchAcceptedAt: now,
        status: OrderStatus.CONFIRMED,
      },
    });

    if (updated.count !== 1) {
      throw new OrderError('ORDER_CANNOT_ACCEPT', 409, 'Order cannot be accepted in its current state');
    }

    await appendOrderStatusEvent(tx, {
      orderId: order.id,
      fromStatus,
      toStatus: OrderStatus.CONFIRMED,
      actorUserId: input.staff.userId,
      actorRoleKey: input.staff.roles[0] ?? null,
      note: 'Branch accepted order',
    });

    await enqueueOrderCustomerNotification({
      db: tx,
      customerUserId: order.customerUserId,
      orderId: order.id,
      orderNumber: order.orderNumber,
      event: ORDER_NOTIFICATION_EVENTS.branchAccepted,
      now,
    });

    const reloaded = await lockOrderForUpdateById(tx, order.id);
    return {
      order: toAdminOrderPublic(reloaded, now),
      changed: true,
      socket: {
        orderId: reloaded.id,
        branchId: reloaded.branchId,
        customerUserId: reloaded.customerUserId,
        event: ORDER_SOCKET_EVENTS.branchAccepted,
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
