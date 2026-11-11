import {
  CupRewardGrantStatus,
  CupRewardTransactionType,
  type Order,
  type Prisma,
} from '@prisma/client-organization';

import {
  ensureCustomerCupRewardAccount,
  lockCustomerCupRewardAccount,
} from '../../cupRewards/cupRewardAccount.service';
import { ensureCustomerLoyaltyWallet, lockCustomerLoyaltyWallet } from '../../loyalty/wallet.service';
import { OrderError } from '../errors';

type OrderLoyaltyUndoRow = Pick<Order, 'id' | 'customerUserId'>;

type OrderCupUndoRow = Pick<
  Order,
  'id' | 'customerUserId' | 'cupRewardUsed' | 'cupRewardGrantId' | 'cupRewardRestoredAt'
>;

/**
 * Removes loyalty ledger rows tied to the order and adjusts the wallet so balances stay consistent.
 */
export async function undoOrderLoyaltyEffectsForDeletion(
  tx: Prisma.TransactionClient,
  order: OrderLoyaltyUndoRow,
): Promise<void> {
  const txns = await tx.loyaltyTransaction.findMany({
    where: { sourceOrderId: order.id },
    select: { pointsDelta: true },
  });
  if (txns.length === 0) {
    return;
  }

  const netDelta = txns.reduce((sum, row) => sum + row.pointsDelta, 0);
  const undoDelta = -netDelta;

  await ensureCustomerLoyaltyWallet(tx, order.customerUserId);
  const locked = await lockCustomerLoyaltyWallet(tx, order.customerUserId);
  const balanceAfter = locked.pointsBalance + undoDelta;
  if (balanceAfter < 0) {
    throw new OrderError(
      'ORDER_DELETE_BLOCKED_LOYALTY_BALANCE',
      409,
      'Cannot delete order: customer loyalty balance would become negative',
    );
  }

  await tx.customerLoyaltyWallet.update({
    where: { customerUserId: order.customerUserId },
    data: { pointsBalance: balanceAfter },
  });

  await tx.loyaltyTransaction.deleteMany({ where: { sourceOrderId: order.id } });
}

/**
 * Reverses cup-reward account and grant state for this order, then deletes cup ledger rows for the order.
 */
export async function undoOrderCupRewardEffectsForDeletion(
  tx: Prisma.TransactionClient,
  order: OrderCupUndoRow,
): Promise<void> {
  if (order.cupRewardUsed && order.cupRewardGrantId && !order.cupRewardRestoredAt) {
    await tx.cupRewardGrant.updateMany({
      where: {
        id: order.cupRewardGrantId,
        customerUserId: order.customerUserId,
        redeemedOrderId: order.id,
      },
      data: {
        status: CupRewardGrantStatus.AVAILABLE,
        redeemedAt: null,
        redeemedOrderId: null,
      },
    });
  }

  const txns = await tx.cupRewardTransaction.findMany({
    where: { sourceOrderId: order.id },
    select: {
      type: true,
      progressDelta: true,
      availableFreeCupsDelta: true,
      cupRewardGrantId: true,
    },
  });

  if (txns.length === 0) {
    return;
  }

  const earnedGrantIds = txns
    .filter(
      (row) =>
        row.type === CupRewardTransactionType.FREE_CUP_EARNED && row.cupRewardGrantId != null,
    )
    .map((row) => row.cupRewardGrantId as string);

  if (earnedGrantIds.length > 0) {
    const spentElsewhere = await tx.cupRewardGrant.count({
      where: {
        id: { in: earnedGrantIds },
        status: CupRewardGrantStatus.REDEEMED,
        redeemedOrderId: { not: order.id },
      },
    });
    if (spentElsewhere > 0) {
      throw new OrderError(
        'ORDER_DELETE_BLOCKED_CUP_REWARD',
        409,
        'Cannot delete order: a cup reward from this order was redeemed on another order',
      );
    }

    await tx.cupRewardGrant.deleteMany({
      where: {
        id: { in: earnedGrantIds },
        customerUserId: order.customerUserId,
      },
    });
  }

  const progressUndo = -txns.reduce((sum, row) => sum + row.progressDelta, 0);
  const availableUndo = -txns.reduce((sum, row) => sum + row.availableFreeCupsDelta, 0);

  await ensureCustomerCupRewardAccount(tx, order.customerUserId);
  const locked = await lockCustomerCupRewardAccount(tx, order.customerUserId);
  const progressAfter = Math.max(0, locked.currentProgress + progressUndo);
  const availableAfter = Math.max(0, locked.availableFreeCups + availableUndo);

  await tx.customerCupRewardAccount.update({
    where: { customerUserId: order.customerUserId },
    data: { currentProgress: progressAfter, availableFreeCups: availableAfter },
  });

  await tx.cupRewardTransaction.deleteMany({ where: { sourceOrderId: order.id } });
}
