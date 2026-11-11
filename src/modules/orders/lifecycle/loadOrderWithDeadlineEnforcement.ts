import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';
import { BranchAcceptanceStatus } from '@prisma/client-organization';

import type { OrderDetailRow } from '../orderDto';
import { ORDER_SOCKET_EVENTS } from '../../../sockets/orderSocketEvents';
import { emitOrderSocketAfterCommit } from '../orderSocketAfterCommit';
import { ensureBranchAcceptanceDeadline } from './ensureBranchAcceptanceDeadline';
import { lockOrderForUpdateById } from './lockOrderForUpdate';

export async function loadOrderDetailWithDeadlineEnforcement(input: {
  organizationPrisma: OrganizationPrismaClient;
  organizationId?: string;
  orderId: string;
  now: Date;
}): Promise<OrderDetailRow> {
  const outcome = await input.organizationPrisma.$transaction(async (tx) => {
    let order = await lockOrderForUpdateById(tx, input.orderId);
    const beforeStatus = order.branchAcceptanceStatus;
    order = await ensureBranchAcceptanceDeadline(tx, order, input.now);
    const branchTimeoutApplied =
      beforeStatus !== BranchAcceptanceStatus.TIMED_OUT &&
      order.branchAcceptanceStatus === BranchAcceptanceStatus.TIMED_OUT;
    return { order, branchTimeoutApplied };
  });

  if (outcome.branchTimeoutApplied && input.organizationId) {
    emitOrderSocketAfterCommit({
      organizationId: input.organizationId,
      orderId: outcome.order.id,
      branchId: outcome.order.branchId,
      customerUserId: outcome.order.customerUserId,
      event: ORDER_SOCKET_EVENTS.branchTimeout,
      occurredAt: input.now,
    });
  }

  return outcome.order;
}
