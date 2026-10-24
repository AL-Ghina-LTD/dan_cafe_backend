import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';
import type { Prisma } from '@prisma/client-organization';

import { getBusinessSetting } from '../businessConfig/businessConfig.service';
import { BUSINESS_CONFIG_KEYS } from '../businessConfig/registry';

export type LoyaltyRedemptionConfigSnapshot = {
  pointsPerBlock: number;
  valueMinorPerBlock: number;
};

export type LoyaltyRedemptionConfig = LoyaltyRedemptionConfigSnapshot & {
  enabled: boolean;
};

type ConfigDbClient =
  | OrganizationPrismaClient
  | Parameters<Parameters<OrganizationPrismaClient['$transaction']>[0]>[0];

export async function loadLoyaltyRedemptionConfig(
  organizationPrisma: ConfigDbClient,
): Promise<LoyaltyRedemptionConfig> {
  const [enabled, pointsPerBlock, valueMinorPerBlock] = await Promise.all([
    getBusinessSetting(organizationPrisma, BUSINESS_CONFIG_KEYS.LOYALTY_REDEMPTION_ENABLED),
    getBusinessSetting(organizationPrisma, BUSINESS_CONFIG_KEYS.LOYALTY_REDEMPTION_POINTS),
    getBusinessSetting(organizationPrisma, BUSINESS_CONFIG_KEYS.LOYALTY_REDEMPTION_VALUE_MINOR),
  ]);

  return {
    enabled,
    pointsPerBlock,
    valueMinorPerBlock,
  };
}
