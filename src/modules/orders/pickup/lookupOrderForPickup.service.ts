import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';
import {
  BranchAcceptanceStatus,
  OrderStatus,
} from '@prisma/client-organization';

import type { StaffAuthorizationContext } from '../../../middleware/authorization/loadStaffAuthorization';
import { parseBranchIdParam } from '../../branches/parseBranchId';
import { assertStaffCanAccessOrderBranch } from '../admin/orderAccess';
import { OrderError } from '../errors';
import { toAdminOrderPublic, type OrderAdminPublic } from '../orderDto';
import { orderDetailInclude } from '../orderInclude';
import { loadOrderDetailWithDeadlineEnforcement } from '../lifecycle/loadOrderWithDeadlineEnforcement';
import { hashPickupQrToken, normalizePickupQrToken } from './pickupQrToken';

function assertOrderCollectableForLookup(order: {
  status: OrderStatus;
  branchAcceptanceStatus: BranchAcceptanceStatus;
  pickupQrConsumedAt: Date | null;
}): void {
  if (order.status === OrderStatus.CANCELLED) {
    throw new OrderError('ORDER_ALREADY_FINALIZED', 409, 'Order is cancelled');
  }
  if (
    order.branchAcceptanceStatus === BranchAcceptanceStatus.DECLINED ||
    order.branchAcceptanceStatus === BranchAcceptanceStatus.TIMED_OUT
  ) {
    throw new OrderError('ORDER_ALREADY_FINALIZED', 409, 'Order was declined by the branch');
  }
  if (order.status === OrderStatus.COMPLETED || order.pickupQrConsumedAt) {
    throw new OrderError('ORDER_ALREADY_COMPLETED', 409, 'Order is already completed');
  }
}

export async function lookupAdminOrderForPickup(input: {
  organizationPrisma: OrganizationPrismaClient;
  staff: StaffAuthorizationContext;
  branchIdParam: string;
  pickupQrTokenRaw?: unknown;
  orderNumberRaw?: unknown;
  now?: Date;
}): Promise<OrderAdminPublic> {
  const now = input.now ?? new Date();
  const branchId = parseBranchIdParam(input.branchIdParam);

  const hasQr =
    input.pickupQrTokenRaw !== undefined &&
    input.pickupQrTokenRaw !== null &&
    String(input.pickupQrTokenRaw).trim() !== '';
  const hasOrderNumber =
    input.orderNumberRaw !== undefined &&
    input.orderNumberRaw !== null &&
    String(input.orderNumberRaw).trim() !== '';

  if (hasQr === hasOrderNumber) {
    throw new OrderError(
      'ORDER_VALIDATION_ERROR',
      400,
      'Provide exactly one of pickupQrToken or orderNumber',
    );
  }

  if (hasQr) {
    const token = normalizePickupQrToken(input.pickupQrTokenRaw);
    const tokenHash = hashPickupQrToken(token);
    const row = await input.organizationPrisma.order.findUnique({
      where: { pickupQrTokenHash: tokenHash },
      include: orderDetailInclude,
    });
    if (!row) {
      throw new OrderError('ORDER_PICKUP_QR_INVALID', 404, 'Pickup QR code not recognized');
    }
    if (row.branchId !== branchId) {
      throw new OrderError('ORDER_FORBIDDEN', 403, 'This order belongs to another branch');
    }
    assertStaffCanAccessOrderBranch(input.staff, row.branchId);
    if (row.pickupQrConsumedAt) {
      throw new OrderError(
        'ORDER_PICKUP_QR_ALREADY_USED',
        409,
        'Pickup QR code has already been used',
      );
    }
    assertOrderCollectableForLookup(row);
    const order = await loadOrderDetailWithDeadlineEnforcement({
      organizationPrisma: input.organizationPrisma,
      orderId: row.id,
      now,
    });
    return toAdminOrderPublic(order, now);
  }

  const orderNumber = String(input.orderNumberRaw).trim();
  if (orderNumber.length === 0 || orderNumber.length > 32) {
    throw new OrderError('ORDER_VALIDATION_ERROR', 400, 'orderNumber is invalid');
  }

  const row = await input.organizationPrisma.order.findFirst({
    where: { orderNumber, branchId },
    include: orderDetailInclude,
  });
  if (!row) {
    throw new OrderError('ORDER_NOT_FOUND', 404, 'Order not found for this branch');
  }
  assertStaffCanAccessOrderBranch(input.staff, row.branchId);
  assertOrderCollectableForLookup(row);

  const order = await loadOrderDetailWithDeadlineEnforcement({
    organizationPrisma: input.organizationPrisma,
    orderId: row.id,
    now,
  });
  return toAdminOrderPublic(order, now);
}
