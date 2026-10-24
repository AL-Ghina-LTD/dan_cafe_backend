import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';

import { loadLoyaltyEarnConfig } from './loyaltyEarnConfig';
import { loadLoyaltyRedemptionConfig } from './loyaltyRedemptionConfig';

export type CustomerLoyaltySummaryPublic = {
  pointsBalance: number;
  enabled: boolean;
  earningEnabled: boolean;
  spendAmountMinor: number;
  pointsPerSpendBlock: number;
  redemptionEnabled: boolean;
  redemptionPointsPerBlock: number;
  redemptionValueMinorPerBlock: number;
};

export async function getCustomerLoyaltySummary(input: {
  organizationPrisma: OrganizationPrismaClient;
  customerUserId: string;
}): Promise<CustomerLoyaltySummaryPublic> {
  const [earnConfig, redemptionConfig] = await Promise.all([
    loadLoyaltyEarnConfig(input.organizationPrisma),
    loadLoyaltyRedemptionConfig(input.organizationPrisma),
  ]);

  const wallet = await input.organizationPrisma.customerLoyaltyWallet.findUnique({
    where: { customerUserId: input.customerUserId },
    select: { pointsBalance: true },
  });

  const pointsBalance = wallet?.pointsBalance ?? 0;

  return {
    pointsBalance,
    enabled: earnConfig.enabled,
    earningEnabled: earnConfig.enabled,
    spendAmountMinor: earnConfig.spendAmountMinor,
    pointsPerSpendBlock: earnConfig.pointsPerSpendBlock,
    redemptionEnabled: redemptionConfig.enabled,
    redemptionPointsPerBlock: redemptionConfig.pointsPerBlock,
    redemptionValueMinorPerBlock: redemptionConfig.valueMinorPerBlock,
  };
}

export async function getCustomerLoyaltyBalance(input: {
  organizationPrisma: OrganizationPrismaClient;
  customerUserId: string;
}): Promise<number> {
  const wallet = await input.organizationPrisma.customerLoyaltyWallet.findUnique({
    where: { customerUserId: input.customerUserId },
    select: { pointsBalance: true },
  });
  return wallet?.pointsBalance ?? 0;
}
