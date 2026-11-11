import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';

import type { StaffAuthorizationContext } from '../../../middleware/authorization/loadStaffAuthorization';
import { assertStaffCanAccessOrderBranch } from '../admin/orderAccess';
import { toAdminOrderPublic, type OrderAdminPublic } from '../orderDto';
import { parseOrderIdParam } from '../parseOrderId';
import { lockOrderForUpdateById } from '../lifecycle/lockOrderForUpdate';
import { ensureBranchAcceptanceDeadline } from '../lifecycle/ensureBranchAcceptanceDeadline';
import { completeReadyOrderInTransaction } from './completeReadyOrder.service';
import { emitOrderSocketAfterCommit } from '../orderSocketAfterCommit';
import { ORDER_SOCKET_EVENTS } from '../../../sockets/orderSocketEvents';

export async function confirmAdminOrderPickup(input: {
  organizationPrisma: OrganizationPrismaClient;
  organizationId?: string;
  staff: StaffAuthorizationContext;
  orderIdParam: string;
  pickupQrTokenRaw?: unknown;
  now?: Date;
}): Promise<{ order: OrderAdminPublic; changed: boolean }> {
  const now = input.now ?? new Date();
  const orderId = parseOrderIdParam(input.orderIdParam);

  const result = await input.organizationPrisma.$transaction(async (tx) => {
    let order = await lockOrderForUpdateById(tx, orderId);
    assertStaffCanAccessOrderBranch(input.staff, order.branchId);
    order = await ensureBranchAcceptanceDeadline(tx, order, now);

    const beforeStatus = order.status;
    const result = await completeReadyOrderInTransaction(tx, {
      orderId: order.id,
      staff: input.staff,
      now,
      pickupQrTokenRaw: input.pickupQrTokenRaw,
      statusNote: 'Order picked up (confirmed)',
    });

    const changed = beforeStatus !== result.order.status;
    return {
      order: toAdminOrderPublic(result.order, now, {
        loyaltyPointsEarned: result.loyaltyPointsEarned,
      }),
      changed,
      socket: changed
        ? {
            orderId: result.order.id,
            branchId: result.order.branchId,
            customerUserId: result.order.customerUserId,
            event: ORDER_SOCKET_EVENTS.completed,
          }
        : undefined,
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
