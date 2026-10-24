import { randomUUID } from 'node:crypto';

import {
  LoyaltyTransactionType,
  type Order,
  type Prisma,
} from '@prisma/client-organization';

import { ensureCustomerLoyaltyWallet, lockCustomerLoyaltyWallet } from './wallet.service';

type OrderRedemptionRow = Pick<
  Order,
  | 'id'
  | 'customerUserId'
  | 'loyaltyPointsRedeemed'
  | 'loyaltyRedemptionRestoredAt'
  | 'loyaltyRedemptionConfigSnapshotJson'
>;

/**
 * Restores redeemed points when an order is cancelled (decline, timeout, direct cancel, approved request).
 * Idempotent: at most one REVERSAL per order.
 */
export async function restoreLoyaltyRedemptionOnce(
  tx: Prisma.TransactionClient,
  order: OrderRedemptionRow,
  restoredAt: Date,
): Promise<boolean> {
  if (order.loyaltyPointsRedeemed <= 0) {
    return false;
  }
  if (order.loyaltyRedemptionRestoredAt) {
    return false;
  }

  const claimed = await tx.order.updateMany({
    where: {
      id: order.id,
      loyaltyPointsRedeemed: { gt: 0 },
      loyaltyRedemptionRestoredAt: null,
    },
    data: { loyaltyRedemptionRestoredAt: restoredAt },
  });

  if (claimed.count !== 1) {
    return false;
  }

  const existingReversal = await tx.loyaltyTransaction.findFirst({
    where: {
      sourceOrderId: order.id,
      type: LoyaltyTransactionType.REVERSAL,
    },
    select: { id: true },
  });
  if (existingReversal) {
    return false;
  }

  const pointsToRestore = order.loyaltyPointsRedeemed;

  await ensureCustomerLoyaltyWallet(tx, order.customerUserId);
  const locked = await lockCustomerLoyaltyWallet(tx, order.customerUserId);
  const balanceAfter = locked.pointsBalance + pointsToRestore;

  await tx.customerLoyaltyWallet.update({
    where: { customerUserId: order.customerUserId },
    data: { pointsBalance: balanceAfter },
  });

  await tx.loyaltyTransaction.create({
    data: {
      id: randomUUID(),
      customerUserId: order.customerUserId,
      type: LoyaltyTransactionType.REVERSAL,
      pointsDelta: pointsToRestore,
      balanceAfter,
      sourceOrderId: order.id,
      eligibleAmountMinor: null,
      earnConfigSnapshotJson: undefined,
      redemptionConfigSnapshotJson:
        order.loyaltyRedemptionConfigSnapshotJson ?? undefined,
      createdByUserId: null,
    },
  });

  return true;
}
