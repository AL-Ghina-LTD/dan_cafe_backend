import { randomUUID } from 'node:crypto';

import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';
import { CancellationRequestStatus, OrderStatus } from '@prisma/client-organization';

import { assertCustomerSessionUser } from '../../auth/session/assertCustomerSessionUser';
import { OrderError } from '../errors';
import { toCustomerOrderPublic, type OrderCustomerPublic } from '../orderDto';
import { parseOrderIdParam } from '../parseOrderId';
import { appendOrderStatusEvent } from './appendOrderStatusEvent';
import { ensureBranchAcceptanceDeadline } from './ensureBranchAcceptanceDeadline';
import {
  canCustomerRequestCancellation,
  isWithinDirectCancelWindow,
} from './orderLifecycleRules';
import { lockOrderForUpdateById } from './lockOrderForUpdate';
import { emitOrderSocketAfterCommit } from '../orderSocketAfterCommit';
import { ORDER_SOCKET_EVENTS } from '../../../sockets/orderSocketEvents';

export async function createCustomerOrderCancellationRequest(input: {
  organizationPrisma: OrganizationPrismaClient;
  organizationId?: string;
  customerUserId: string;
  orderIdParam: string;
  reason?: string | null;
  now?: Date;
}): Promise<{ order: OrderCustomerPublic; created: boolean }> {
  const now = input.now ?? new Date();
  const orderId = parseOrderIdParam(input.orderIdParam);

  const result = await input.organizationPrisma.$transaction(async (tx) => {
    await assertCustomerSessionUser(tx, input.customerUserId, now);

    let order = await lockOrderForUpdateById(tx, orderId);
    if (order.customerUserId !== input.customerUserId) {
      throw new OrderError('ORDER_NOT_FOUND', 404, 'Order not found');
    }

    order = await ensureBranchAcceptanceDeadline(tx, order, now);

    if (order.cancellationRequest) {
      if (order.cancellationRequest.status === CancellationRequestStatus.PENDING) {
        throw new OrderError(
          'CANCELLATION_REQUEST_ALREADY_EXISTS',
          409,
          'A pending cancellation request already exists for this order',
        );
      }
      throw new OrderError(
        'CANCELLATION_REQUEST_NOT_ALLOWED',
        409,
        'A cancellation request already exists for this order',
      );
    }

    if (isWithinDirectCancelWindow(order.createdAt, now)) {
      throw new OrderError(
        'CANCELLATION_REQUEST_NOT_ALLOWED',
        400,
        'Use direct cancellation within the first 3 minutes after placing the order',
      );
    }

    if (!canCustomerRequestCancellation(order, now, null)) {
      throw new OrderError('CANCELLATION_REQUEST_NOT_ALLOWED', 400, 'Cancellation request is not allowed for this order');
    }

    if (order.status === OrderStatus.CANCELLED) {
      throw new OrderError('ORDER_ALREADY_FINALIZED', 409, 'Order is already cancelled');
    }

    await tx.orderCancellationRequest.create({
      data: {
        id: randomUUID(),
        orderId: order.id,
        customerUserId: input.customerUserId,
        status: CancellationRequestStatus.PENDING,
        requestedReason: input.reason?.trim() || null,
        requestedAt: now,
      },
    });

    await appendOrderStatusEvent(tx, {
      orderId: order.id,
      fromStatus: order.status,
      toStatus: order.status,
      actorUserId: input.customerUserId,
      actorRoleKey: 'CUSTOMER',
      note: 'Customer submitted a cancellation request',
    });

    const reloaded = await lockOrderForUpdateById(tx, order.id);
    return {
      order: toCustomerOrderPublic(reloaded, now),
      created: true,
      socket: {
        orderId: reloaded.id,
        branchId: reloaded.branchId,
        customerUserId: reloaded.customerUserId,
        event: ORDER_SOCKET_EVENTS.cancellationRequested,
      },
    };
  });

  if (result.created && result.socket && input.organizationId) {
    emitOrderSocketAfterCommit({
      organizationId: input.organizationId,
      ...result.socket,
      occurredAt: now,
    });
  }

  return { order: result.order, created: result.created };
}
