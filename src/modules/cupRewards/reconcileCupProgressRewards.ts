import { type Prisma } from '@prisma/client-organization';

import type { CupRewardConfigSnapshot } from './cupRewardConfig';
import { requiredPaidCupsForFree } from './cupRewardConfig';
import type { CupRewardAccountRow } from './cupRewardAccount.service';
import {
  clearInvalidCupProgressWhilePaused,
  isCustomerCupRewardEarningPaused,
} from './cupRewardEarningPause.service';
import { createEarnedCupRewardGrants } from './cupRewardGrant.service';

/**
 * Applies at most one earned cup reward per call when progress meets the target
 * and earning is not paused. Progress resets to zero on grant with no carry-forward.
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

  const earningPaused = await isCustomerCupRewardEarningPaused(
    tx,
    input.account.customerUserId,
  );

  if (earningPaused) {
    const progressAfter = await clearInvalidCupProgressWhilePaused(tx, input.account);
    return { ...input.account, currentProgress: progressAfter };
  }

  const progress = input.account.currentProgress;
  if (progress < requiredPaid) {
    return input.account;
  }

  const availableAfter = input.account.availableFreeCups + 1;

  await tx.customerCupRewardAccount.update({
    where: { customerUserId: input.account.customerUserId },
    data: {
      currentProgress: 0,
      availableFreeCups: availableAfter,
    },
  });

  await createEarnedCupRewardGrants(tx, {
    customerUserId: input.account.customerUserId,
    count: 1,
    config: input.config,
    sourceOrderId: input.sourceOrderId,
    account: input.account,
    progressAfter: 0,
    availableAfter,
    progressConsumed: requiredPaid,
  });

  return { ...input.account, currentProgress: 0, availableFreeCups: availableAfter };
}