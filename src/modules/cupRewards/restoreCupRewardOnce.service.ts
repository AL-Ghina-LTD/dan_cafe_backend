import { randomUUID } from 'node:crypto';

import {
  CupRewardTransactionType,
  type Order,
  type Prisma,
} from '@prisma/client-organization';

import {
  ensureCustomerCupRewardAccount,
  lockCustomerCupRewardAccount,
} from './cupRewardAccount.service';

type OrderCupRestoreRow = Pick<
  Order,
  | 'id'
  | 'customerUserId'
  | 'cupRewardUsed'
  | 'cupRewardRestoredAt'
  | 'cupRewardConfigSnapshotJson'
>;

export async function restoreCupRewardOnce(
  tx: Prisma.TransactionClient,
  order: OrderCupRestoreRow,
  restoredAt: Date,
): Promise<boolean> {
  if (!order.cupRewardUsed) {
    return false;
  }
  if (order.cupRewardRestoredAt) {
    return false;
  }

  const claimed = await tx.order.updateMany({
    where: {
      id: order.id,
      cupRewardUsed: true,
      cupRewardRestoredAt: null,
    },
    data: { cupRewardRestoredAt: restoredAt },
  });

  if (claimed.count !== 1) {
    return false;
  }

  const existing = await tx.cupRewardTransaction.findFirst({
    where: {
      sourceOrderId: order.id,
      type: CupRewardTransactionType.REWARD_RESTORED,
    },
    select: { id: true },
  });
  if (existing) {
    return false;
  }

  await ensureCustomerCupRewardAccount(tx, order.customerUserId);
  const locked = await lockCustomerCupRewardAccount(tx, order.customerUserId);
  const availableAfter = locked.availableFreeCups + 1;

  await tx.customerCupRewardAccount.update({
    where: { customerUserId: order.customerUserId },
    data: { availableFreeCups: availableAfter },
  });

  await tx.cupRewardTransaction.create({
    data: {
      id: randomUUID(),
      customerUserId: order.customerUserId,
      type: CupRewardTransactionType.REWARD_RESTORED,
      progressDelta: 0,
      progressAfter: locked.currentProgress,
      availableFreeCupsDelta: 1,
      availableFreeCupsAfter: availableAfter,
      sourceOrderId: order.id,
      configSnapshotJson: order.cupRewardConfigSnapshotJson ?? undefined,
    },
  });

  return true;
}
