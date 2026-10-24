import { randomUUID } from 'node:crypto';

import {
  CupRewardTransactionType,
  type Prisma,
} from '@prisma/client-organization';

import type { CupRewardConfigSnapshot } from './cupRewardConfig';
import { requiredPaidCupsForFree } from './cupRewardConfig';
import type { CupRewardAccountRow } from './cupRewardAccount.service';

/**
 * Applies earned free cups when progress meets the current configured target.
 * Uses the active freeCupNumber at reconciliation time (config change safety).
 */
export async function reconcileCupProgressRewards(
  tx: Prisma.TransactionClient,
  input: {
    account: CupRewardAccountRow;
    config: CupRewardConfigSnapshot;
    sourceOrderId?: string;
  },
): Promise<CupRewardAccountRow> {
  const requiredPaid = requiredPaidCupsForFree(input.config.freeCupNumber);
  if (requiredPaid <= 0) {
    return input.account;
  }

  let progress = input.account.currentProgress;
  let available = input.account.availableFreeCups;
  let earnedCount = 0;
  let progressConsumed = 0;

  while (progress >= requiredPaid) {
    progress -= requiredPaid;
    progressConsumed += requiredPaid;
    available += 1;
    earnedCount += 1;
  }

  if (earnedCount > 0) {
    await tx.cupRewardTransaction.create({
      data: {
        id: randomUUID(),
        customerUserId: input.account.customerUserId,
        type: CupRewardTransactionType.FREE_CUP_EARNED,
        progressDelta: -progressConsumed,
        progressAfter: progress,
        availableFreeCupsDelta: earnedCount,
        availableFreeCupsAfter: available,
        sourceOrderId: input.sourceOrderId ?? null,
        configSnapshotJson: input.config as Prisma.InputJsonValue,
      },
    });
  }

  if (
    progress !== input.account.currentProgress ||
    available !== input.account.availableFreeCups
  ) {
    await tx.customerCupRewardAccount.update({
      where: { customerUserId: input.account.customerUserId },
      data: {
        currentProgress: progress,
        availableFreeCups: available,
      },
    });
    return { ...input.account, currentProgress: progress, availableFreeCups: available };
  }

  return input.account;
}
