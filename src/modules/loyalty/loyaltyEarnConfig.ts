import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';
import type { Prisma } from '@prisma/client-organization';

import { getBusinessSetting } from '../businessConfig/businessConfig.service';
import { BUSINESS_CONFIG_KEYS } from '../businessConfig/registry';

export type LoyaltyEarnConfigSnapshot = {
  enabled: boolean;
  spendAmountMinor: number;
  pointsPerSpendBlock: number;
};

export async function loadLoyaltyEarnConfig(
  organizationPrisma: OrganizationPrismaClient | Prisma.TransactionClient,
): Promise<LoyaltyEarnConfigSnapshot> {
  const [enabled, spendAmountMinor, pointsPerSpendBlock] = await Promise.all([
    getBusinessSetting(organizationPrisma, BUSINESS_CONFIG_KEYS.LOYALTY_ENABLED),
    getBusinessSetting(organizationPrisma, BUSINESS_CONFIG_KEYS.LOYALTY_SPEND_AMOUNT_MINOR),
    getBusinessSetting(organizationPrisma, BUSINESS_CONFIG_KEYS.LOYALTY_POINTS_PER_SPEND_BLOCK),
  ]);

  return {
    enabled,
    spendAmountMinor,
    pointsPerSpendBlock,
  };
}

export function calculateEarnPoints(input: {
  config: LoyaltyEarnConfigSnapshot;
  eligibleAmountMinor: number;
}): number {
  if (!input.config.enabled) {
    return 0;
  }
  if (input.eligibleAmountMinor <= 0 || input.config.spendAmountMinor <= 0) {
    return 0;
  }
  const blocks = Math.floor(input.eligibleAmountMinor / input.config.spendAmountMinor);
  if (blocks <= 0) {
    return 0;
  }
  return blocks * input.config.pointsPerSpendBlock;
}
