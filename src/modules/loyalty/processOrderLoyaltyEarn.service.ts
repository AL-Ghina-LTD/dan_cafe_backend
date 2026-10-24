import { randomUUID } from 'node:crypto';

import type { Order } from '@prisma/client-organization';
import {
  LoyaltyTransactionType,
  OrderStatus,
  type Prisma,
} from '@prisma/client-organization';

import {
  calculateEarnPoints,
  loadLoyaltyEarnConfig,
  type LoyaltyEarnConfigSnapshot,
} from './loyaltyEarnConfig';
import { ensureCustomerLoyaltyWallet, lockCustomerLoyaltyWallet } from './wallet.service';

export type ProcessOrderLoyaltyEarnResult = {
  pointsEarned: number;
  loyaltyProcessed: boolean;
};

/**
 * Idempotent loyalty processing when an order is COMPLETED.
 * Must run inside the same transaction as the status transition.
 */
export async function processOrderLoyaltyEarn(
  tx: Prisma.TransactionClient,
  order: Pick<Order, 'id' | 'customerUserId' | 'status' | 'totalAmountMinor' | 'loyaltyProcessedAt'>,
  processedAt: Date,
): Promise<ProcessOrderLoyaltyEarnResult> {
  if (order.status !== OrderStatus.COMPLETED) {
    return { pointsEarned: 0, loyaltyProcessed: false };
  }

  if (order.loyaltyProcessedAt) {
    const existing = await tx.loyaltyTransaction.findFirst({
      where: { sourceOrderId: order.id, type: LoyaltyTransactionType.EARN },
      select: { pointsDelta: true },
    });
    return {
      pointsEarned: existing?.pointsDelta ?? 0,
      loyaltyProcessed: true,
    };
  }

  const claimed = await tx.order.updateMany({
    where: {
      id: order.id,
      status: OrderStatus.COMPLETED,
      loyaltyProcessedAt: null,
    },
    data: { loyaltyProcessedAt: processedAt },
  });

  if (claimed.count !== 1) {
    const existing = await tx.loyaltyTransaction.findFirst({
      where: { sourceOrderId: order.id, type: LoyaltyTransactionType.EARN },
      select: { pointsDelta: true },
    });
    return {
      pointsEarned: existing?.pointsDelta ?? 0,
      loyaltyProcessed: true,
    };
  }

  const config = await loadLoyaltyEarnConfig(tx);
  // L6: totalAmountMinor is final payable after loyalty discount (money actually paid).
  const eligibleAmountMinor = order.totalAmountMinor;
  const pointsEarned = calculateEarnPoints({ config, eligibleAmountMinor });

  if (pointsEarned > 0) {
    await ensureCustomerLoyaltyWallet(tx, order.customerUserId);
    const locked = await lockCustomerLoyaltyWallet(tx, order.customerUserId);
    const balanceAfter = locked.pointsBalance + pointsEarned;

    await tx.customerLoyaltyWallet.update({
      where: { customerUserId: order.customerUserId },
      data: { pointsBalance: balanceAfter },
    });

    const snapshot: LoyaltyEarnConfigSnapshot = { ...config };
    await tx.loyaltyTransaction.create({
      data: {
        id: randomUUID(),
        customerUserId: order.customerUserId,
        type: LoyaltyTransactionType.EARN,
        pointsDelta: pointsEarned,
        balanceAfter,
        sourceOrderId: order.id,
        eligibleAmountMinor,
        earnConfigSnapshotJson: snapshot as Prisma.InputJsonValue,
        createdByUserId: null,
      },
    });
  }

  return { pointsEarned, loyaltyProcessed: true };
}
