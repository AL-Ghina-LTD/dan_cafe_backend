import { randomUUID } from 'node:crypto';

import type { Order } from '@prisma/client-organization';
import {
  CupRewardTransactionType,
  OrderStatus,
  type Prisma,
} from '@prisma/client-organization';

import {
  ensureCustomerCupRewardAccount,
  lockCustomerCupRewardAccount,
} from './cupRewardAccount.service';
import { loadCupRewardConfig } from './cupRewardConfig';
import { finalizeExpiredCupRewardRedemptionOrders } from './finalizeExpiredCupRewardRedemptionOrders.service';
import { isCustomerCupRewardEarningPaused } from './cupRewardEarningPause.service';
import { reconcileCupProgressRewards } from './reconcileCupProgressRewards';

export type ProcessOrderCupStampEarnResult = {
  stampEarned: boolean;
  cupProcessed: boolean;
};

type OrderForCupEarn = Pick<
  Order,
  'id' | 'customerUserId' | 'branchId' | 'status' | 'cupProcessedAt' | 'cupRewardUsed'
>;

export async function processOrderCupStampEarn(
  tx: Prisma.TransactionClient,
  order: OrderForCupEarn,
  processedAt: Date,
): Promise<ProcessOrderCupStampEarnResult> {
  if (order.status !== OrderStatus.COMPLETED) {
    return { stampEarned: false, cupProcessed: false };
  }

  if (order.cupProcessedAt) {
    const existing = await tx.cupRewardTransaction.findFirst({
      where: {
        sourceOrderId: order.id,
        type: CupRewardTransactionType.STAMP_EARNED,
      },
      select: { id: true },
    });
    return { stampEarned: Boolean(existing), cupProcessed: true };
  }

  const claimed = await tx.order.updateMany({
    where: {
      id: order.id,
      status: OrderStatus.COMPLETED,
      cupProcessedAt: null,
    },
    data: { cupProcessedAt: processedAt },
  });

  if (claimed.count !== 1) {
    const existing = await tx.cupRewardTransaction.findFirst({
      where: {
        sourceOrderId: order.id,
        type: CupRewardTransactionType.STAMP_EARNED,
      },
      select: { id: true },
    });
    return { stampEarned: Boolean(existing), cupProcessed: true };
  }

  const config = await loadCupRewardConfig(tx);
  if (!config.enabled) {
    return { stampEarned: false, cupProcessed: true };
  }

  if (order.cupRewardUsed) {
    return { stampEarned: false, cupProcessed: true };
  }

  const branch = await tx.branch.findUnique({
    where: { id: order.branchId },
    select: { cupRewardsEnabled: true },
  });
  if (!branch?.cupRewardsEnabled) {
    return { stampEarned: false, cupProcessed: true };
  }

  await finalizeExpiredCupRewardRedemptionOrders(
    tx,
    order.customerUserId,
    processedAt,
  );

  await ensureCustomerCupRewardAccount(tx, order.customerUserId);
  let account = await lockCustomerCupRewardAccount(tx, order.customerUserId);

  if (await isCustomerCupRewardEarningPaused(tx, order.customerUserId)) {
    return { stampEarned: false, cupProcessed: true };
  }

  const progressAfter = account.currentProgress + 1;

  await tx.customerCupRewardAccount.update({
    where: { customerUserId: order.customerUserId },
    data: { currentProgress: progressAfter },
  });

  await tx.cupRewardTransaction.create({
    data: {
      id: randomUUID(),
      customerUserId: order.customerUserId,
      type: CupRewardTransactionType.STAMP_EARNED,
      progressDelta: 1,
      progressAfter,
      availableFreeCupsDelta: 0,
      availableFreeCupsAfter: account.availableFreeCups,
      sourceOrderId: order.id,
      configSnapshotJson: config as Prisma.InputJsonValue,
    },
  });

  account = { ...account, currentProgress: progressAfter };
  await reconcileCupProgressRewards(tx, {
    account,
    config,
    sourceOrderId: order.id,
  });

  return { stampEarned: true, cupProcessed: true };
}
