import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';

import {
  ensureCustomerCupRewardAccount,
  lockCustomerCupRewardAccount,
} from './cupRewardAccount.service';
import {
  loadCupRewardConfig,
  requiredPaidCupsForFree,
} from './cupRewardConfig';
import { reconcileCupProgressRewards } from './reconcileCupProgressRewards';

export type CustomerCupRewardSummaryPublic = {
  enabled: boolean;
  freeCupNumber: number;
  completedProgress: number;
  requiredPaidCups: number;
  remainingUntilReward: number;
  availableFreeCups: number;
};

export async function getCustomerCupRewardSummary(input: {
  organizationPrisma: OrganizationPrismaClient;
  customerUserId: string;
}): Promise<CustomerCupRewardSummaryPublic> {
  return input.organizationPrisma.$transaction(async (tx) => {
    const config = await loadCupRewardConfig(tx);
    const requiredPaidCups = requiredPaidCupsForFree(config.freeCupNumber);

    if (!config.enabled) {
      return {
        enabled: false,
        freeCupNumber: config.freeCupNumber,
        completedProgress: 0,
        requiredPaidCups,
        remainingUntilReward: requiredPaidCups,
        availableFreeCups: 0,
      };
    }

    await ensureCustomerCupRewardAccount(tx, input.customerUserId);
    let account = await lockCustomerCupRewardAccount(tx, input.customerUserId);
    account = await reconcileCupProgressRewards(tx, {
      account,
      config,
    });

    const remainingUntilReward =
      requiredPaidCups > 0
        ? Math.max(0, requiredPaidCups - account.currentProgress)
        : 0;

    return {
      enabled: true,
      freeCupNumber: config.freeCupNumber,
      completedProgress: account.currentProgress,
      requiredPaidCups,
      remainingUntilReward,
      availableFreeCups: account.availableFreeCups,
    };
  });
}

export async function getStaffCupRewardSummary(input: {
  organizationPrisma: OrganizationPrismaClient;
  customerUserId: string;
}): Promise<Pick<
  CustomerCupRewardSummaryPublic,
  'enabled' | 'completedProgress' | 'requiredPaidCups' | 'availableFreeCups'
>> {
  const full = await getCustomerCupRewardSummary(input);
  return {
    enabled: full.enabled,
    completedProgress: full.completedProgress,
    requiredPaidCups: full.requiredPaidCups,
    availableFreeCups: full.availableFreeCups,
  };
}
