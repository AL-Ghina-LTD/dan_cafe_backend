import type { Prisma } from '@prisma/client-organization';

import { CupRewardError } from './errors';
import type { CupRewardConfigSnapshot } from './cupRewardConfig';
import { lockOldestAvailableCupRewardGrant } from './cupRewardGrant.service';

export type ValidatedCupRewardRedemption = {
  grantId: string;
  rewardValueMinor: number;
  discountMinor: number;
  configSnapshotJson: unknown;
};

export async function resolveCupRewardRedemption(
  tx: Prisma.TransactionClient,
  input: {
    useCupReward: boolean;
    config: CupRewardConfigSnapshot;
    branchCupRewardsEnabled: boolean;
    customerUserId: string;
    orderSubtotalMinor: number;
  },
): Promise<ValidatedCupRewardRedemption | null> {
  if (!input.useCupReward) {
    return null;
  }

  if (!input.config.enabled) {
    throw new CupRewardError('CUP_REWARD_DISABLED', 400, 'Cup rewards are not enabled');
  }

  if (!input.branchCupRewardsEnabled) {
    throw new CupRewardError(
      'CUP_REWARD_BRANCH_NOT_PARTICIPATING',
      400,
      'This branch does not participate in the cup reward program',
    );
  }

  if (input.orderSubtotalMinor <= 0) {
    throw new CupRewardError(
      'CUP_REWARD_EMPTY_CART',
      400,
      'Cart must contain at least one product to use a cup reward',
    );
  }

  const grant = await lockOldestAvailableCupRewardGrant(tx, input.customerUserId);
  if (!grant) {
    throw new CupRewardError(
      'CUP_REWARD_NOT_AVAILABLE',
      400,
      'No cup reward is available',
    );
  }

  const discountMinor = Math.min(grant.rewardValueMinor, input.orderSubtotalMinor);

  return {
    grantId: grant.id,
    rewardValueMinor: grant.rewardValueMinor,
    discountMinor,
    configSnapshotJson: grant.configSnapshotJson ?? input.config,
  };
}
