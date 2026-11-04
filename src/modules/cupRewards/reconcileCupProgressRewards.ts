import { type Prisma } from '@prisma/client-organization';

import type { CupRewardConfigSnapshot } from './cupRewardConfig';
import { requiredPaidCupsForFree } from './cupRewardConfig';
import type { CupRewardAccountRow } from './cupRewardAccount.service';
import { createEarnedCupRewardGrants } from './cupRewardGrant.service';

/**
 * Applies earned cup rewards when progress meets the current configured target.
 * Each earned reward is stored as a grant with the active reward value snapshot.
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
    await tx.customerCupRewardAccount.update({
      where: { customerUserId: input.account.customerUserId },
      data: {
        currentProgress: progress,
        availableFreeCups: available,
      },
    });

    await createEarnedCupRewardGrants(tx, {
      customerUserId: input.account.customerUserId,
      count: earnedCount,
      config: input.config,
      sourceOrderId: input.sourceOrderId,
      account: input.account,
      progressAfter: progress,
      availableAfter: available,
      progressConsumed,
    });

    return { ...input.account, currentProgress: progress, availableFreeCups: available };
  }

  return input.account;
}
