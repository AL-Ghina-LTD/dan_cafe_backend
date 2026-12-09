import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';

import { minorUnitsToMoneyString } from '../orders/money';
import {
  ensureCustomerCupRewardAccount,
  lockCustomerCupRewardAccount,
} from './cupRewardAccount.service';
import {
  loadCupRewardConfig,
  requiredPaidCupsForFree,
} from './cupRewardConfig';
import {
  countAvailableCupRewardGrants,
  peekOldestAvailableCupRewardGrant,
} from './cupRewardGrant.service';
import { finalizeExpiredCupRewardRedemptionOrders } from './finalizeExpiredCupRewardRedemptionOrders.service';
import { reconcileCupProgressRewards } from './reconcileCupProgressRewards';

export type CustomerCupRewardAvailableRewardPublic = {
  value: string;
};

export type CustomerCupRewardSummaryPublic = {
  enabled: boolean;
  freeCupNumber: number;
  requiredPurchases: number;
  completedProgress: number;
  requiredPaidCups: number;
  remainingUntilReward: number;
  availableRewards: number;
  availableFreeCups: number;
  nextRewardValue: string;
  availableReward: CustomerCupRewardAvailableRewardPublic | null;
};

export async function getCustomerCupRewardSummary(input: {
  organizationPrisma: OrganizationPrismaClient;
  customerUserId: string;
}): Promise<CustomerCupRewardSummaryPublic> {
  return input.organizationPrisma.$transaction(async (tx) => {
    const now = new Date();
    const config = await loadCupRewardConfig(tx);
    const requiredPaidCups = requiredPaidCupsForFree(config.freeCupNumber);

    if (!config.enabled) {
      return {
        enabled: false,
        freeCupNumber: config.freeCupNumber,
        requiredPurchases: requiredPaidCups,
        completedProgress: 0,
        requiredPaidCups,
        remainingUntilReward: requiredPaidCups,
        availableRewards: 0,
        availableFreeCups: 0,
        nextRewardValue: minorUnitsToMoneyString(config.rewardValueMinor),
        availableReward: null,
      };
    }

    await finalizeExpiredCupRewardRedemptionOrders(tx, input.customerUserId, now);

    await ensureCustomerCupRewardAccount(tx, input.customerUserId);
    let account = await lockCustomerCupRewardAccount(tx, input.customerUserId);
    account = await reconcileCupProgressRewards(tx, {
      account,
      config,
    });

    const availableRewards = await countAvailableCupRewardGrants(
      tx,
      input.customerUserId,
    );
    const oldestGrant = await peekOldestAvailableCupRewardGrant(
      tx,
      input.customerUserId,
    );

    const remainingUntilReward =
      requiredPaidCups > 0
        ? Math.max(0, requiredPaidCups - account.currentProgress)
        : 0;

    const fifoValueMinor =
      oldestGrant?.rewardValueMinor ?? config.rewardValueMinor;

    return {
      enabled: true,
      freeCupNumber: config.freeCupNumber,
      requiredPurchases: requiredPaidCups,
      completedProgress: account.currentProgress,
      requiredPaidCups,
      remainingUntilReward,
      availableRewards,
      availableFreeCups: availableRewards,
      nextRewardValue: minorUnitsToMoneyString(fifoValueMinor),
      availableReward:
        availableRewards > 0
          ? { value: minorUnitsToMoneyString(fifoValueMinor) }
          : null,
    };
  });
}

export async function getStaffCupRewardSummary(input: {
  organizationPrisma: OrganizationPrismaClient;
  customerUserId: string;
}): Promise<Pick<
  CustomerCupRewardSummaryPublic,
  | 'enabled'
  | 'completedProgress'
  | 'requiredPaidCups'
  | 'availableRewards'
  | 'nextRewardValue'
>> {
  const full = await getCustomerCupRewardSummary(input);
  return {
    enabled: full.enabled,
    completedProgress: full.completedProgress,
    requiredPaidCups: full.requiredPaidCups,
    availableRewards: full.availableRewards,
    nextRewardValue: full.nextRewardValue,
  };
}
