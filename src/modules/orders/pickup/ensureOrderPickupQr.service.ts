import type { Order, Prisma } from '@prisma/client-organization';
import { BranchAcceptanceStatus, OrderStatus } from '@prisma/client-organization';

import { createPickupQrTokenPair } from './pickupQrToken';

function orderEligibleForPickupQr(order: Pick<Order, 'status' | 'branchAcceptanceStatus'>): boolean {
  if (order.status === OrderStatus.COMPLETED || order.status === OrderStatus.CANCELLED) {
    return false;
  }
  if (
    order.branchAcceptanceStatus === BranchAcceptanceStatus.DECLINED ||
    order.branchAcceptanceStatus === BranchAcceptanceStatus.TIMED_OUT
  ) {
    return false;
  }
  return true;
}

/** Idempotently assign a pickup QR token (never rotates an existing token). */
export async function ensureOrderPickupQrInTransaction(
  tx: Prisma.TransactionClient,
  order: Pick<Order, 'id' | 'status' | 'branchAcceptanceStatus' | 'pickupQrToken' | 'pickupQrTokenHash'>,
): Promise<{ pickupQrToken: string | null }> {
  if (order.pickupQrToken && order.pickupQrTokenHash) {
    return { pickupQrToken: order.pickupQrToken };
  }
  if (!orderEligibleForPickupQr(order)) {
    return { pickupQrToken: null };
  }

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const { token, tokenHash } = createPickupQrTokenPair();
    const updated = await tx.order.updateMany({
      where: { id: order.id, pickupQrTokenHash: null },
      data: { pickupQrToken: token, pickupQrTokenHash: tokenHash },
    });
    if (updated.count === 1) {
      return { pickupQrToken: token };
    }
    const reloaded = await tx.order.findUnique({ where: { id: order.id } });
    if (reloaded?.pickupQrToken) {
      return { pickupQrToken: reloaded.pickupQrToken };
    }
  }

  return { pickupQrToken: order.pickupQrToken };
}

export function resolveCustomerPickupQrToken(
  order: Pick<
    Order,
    | 'status'
    | 'branchAcceptanceStatus'
    | 'pickupQrToken'
    | 'pickupQrConsumedAt'
  >,
): string | null {
  if (order.pickupQrConsumedAt) {
    return null;
  }
  if (!order.pickupQrToken) {
    return null;
  }
  if (order.status === OrderStatus.COMPLETED || order.status === OrderStatus.CANCELLED) {
    return null;
  }
  if (
    order.branchAcceptanceStatus === BranchAcceptanceStatus.DECLINED ||
    order.branchAcceptanceStatus === BranchAcceptanceStatus.TIMED_OUT
  ) {
    return null;
  }
  return order.pickupQrToken;
}
