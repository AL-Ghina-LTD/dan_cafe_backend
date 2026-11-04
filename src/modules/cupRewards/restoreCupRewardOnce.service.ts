import type { Order, Prisma } from '@prisma/client-organization';
import { CupRewardTransactionType } from '@prisma/client-organization';

import {
  ensureCustomerCupRewardAccount,
  lockCustomerCupRewardAccount,
} from './cupRewardAccount.service';
import { restoreCupRewardGrant } from './cupRewardGrant.service';

type OrderCupRestoreRow = Pick<
  Order,
  | 'id'
  | 'customerUserId'
  | 'cupRewardUsed'
  | 'cupRewardRestoredAt'
  | 'cupRewardGrantId'
  | 'cupRewardValueMinor'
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
  if (!order.cupRewardGrantId) {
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

  const restored = await restoreCupRewardGrant(tx, {
    grantId: order.cupRewardGrantId,
    orderId: order.id,
    customerUserId: order.customerUserId,
    rewardValueMinor: order.cupRewardValueMinor,
    configSnapshotJson: order.cupRewardConfigSnapshotJson,
    accountProgress: locked.currentProgress,
    availableAfter,
  });

  return restored;
}
