import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';
import { CancellationRequestStatus } from '@prisma/client-organization';

import type { StaffAuthorizationContext } from '../../../middleware/authorization/loadStaffAuthorization';
import { OrderError } from '../errors';
import { toAdminOrderPublic, type OrderAdminPublic } from '../orderDto';
import { parseOrderIdParam } from '../parseOrderId';
import { appendOrderStatusEvent } from './appendOrderStatusEvent';
import { assertStaffCanReviewCancellation } from './approveCancellationRequest.service';
import { ensureBranchAcceptanceDeadline } from './ensureBranchAcceptanceDeadline';
import { lockOrderForUpdateById } from './lockOrderForUpdate';
import { emitOrderSocketAfterCommit } from '../orderSocketAfterCommit';
import { ORDER_SOCKET_EVENTS } from '../../../sockets/orderSocketEvents';

export async function rejectAdminOrderCancellationRequest(input: {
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
    if (request.status === CancellationRequestStatus.REJECTED) {
      return { order: toAdminOrderPublic(order, now), changed: false };
    }
    if (request.status !== CancellationRequestStatus.PENDING) {
      throw new OrderError('CANCELLATION_REQUEST_NOT_PENDING', 409, 'Cancellation request is not pending');
    }

    const updated = await tx.orderCancellationRequest.updateMany({
      where: { id: request.id, status: CancellationRequestStatus.PENDING },
      data: {
        status: CancellationRequestStatus.REJECTED,
        reviewedByUserId: input.staff.userId,
        reviewedAt: now,
        reviewNote: input.reviewNote?.trim() || null,
      },
    });

    if (updated.count !== 1) {
      throw new OrderError('CANCELLATION_REQUEST_NOT_PENDING', 409, 'Cancellation request is not pending');
    }

    await appendOrderStatusEvent(tx, {
      orderId: order.id,
      fromStatus: order.status,
      toStatus: order.status,
      actorUserId: input.staff.userId,
      actorRoleKey: input.staff.roles[0] ?? null,
      note: input.reviewNote?.trim() || 'Cancellation request rejected',
    });

    const reloaded = await lockOrderForUpdateById(tx, order.id);
    return {
      order: toAdminOrderPublic(reloaded, now),
      changed: true,
      socket: {
        orderId: reloaded.id,
        branchId: reloaded.branchId,
        customerUserId: reloaded.customerUserId,
        event: ORDER_SOCKET_EVENTS.cancellationRejected,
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
