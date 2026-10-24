import { randomUUID } from 'node:crypto';

import {
  LoyaltyTransactionType,
  type Prisma,
} from '@prisma/client-organization';

import { LoyaltyError } from './errors';
import type { LoyaltyRedemptionConfigSnapshot } from './loyaltyRedemptionConfig';
import { ensureCustomerLoyaltyWallet, lockCustomerLoyaltyWallet } from './wallet.service';

export async function redeemPointsForOrder(
  tx: Prisma.TransactionClient,
  input: {
    orderId: string;
    customerUserId: string;
    pointsRedeemed: number;
    discountMinor: number;
    snapshot: LoyaltyRedemptionConfigSnapshot;
  },
): Promise<void> {
  if (input.pointsRedeemed <= 0) {
    return;
  }

  await ensureCustomerLoyaltyWallet(tx, input.customerUserId);
  const locked = await lockCustomerLoyaltyWallet(tx, input.customerUserId);

  if (locked.pointsBalance < input.pointsRedeemed) {
    throw new LoyaltyError(
      'LOYALTY_INSUFFICIENT_POINTS',
      400,
      'Insufficient loyalty points for this redemption',
    );
  }

  const balanceAfter = locked.pointsBalance - input.pointsRedeemed;

  await tx.customerLoyaltyWallet.update({
    where: { customerUserId: input.customerUserId },
    data: { pointsBalance: balanceAfter },
  });

  try {
    await tx.loyaltyTransaction.create({
      data: {
        id: randomUUID(),
        customerUserId: input.customerUserId,
        type: LoyaltyTransactionType.REDEEM,
        pointsDelta: -input.pointsRedeemed,
        balanceAfter,
        sourceOrderId: input.orderId,
        eligibleAmountMinor: null,
        earnConfigSnapshotJson: undefined,
        redemptionConfigSnapshotJson: input.snapshot as Prisma.InputJsonValue,
        createdByUserId: null,
      },
    });
  } catch (error) {
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      (error as { code: string }).code === 'P2002'
    ) {
      return;
    }
    throw error;
  }
}
