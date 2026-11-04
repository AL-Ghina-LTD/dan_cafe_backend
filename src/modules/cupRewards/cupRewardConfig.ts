import type { Prisma } from '@prisma/client-organization';

import { getBusinessSetting } from '../businessConfig/businessConfig.service';
import { BUSINESS_CONFIG_KEYS } from '../businessConfig/registry';

export type CupRewardConfigSnapshot = {
  enabled: boolean;
  freeCupNumber: number;
  rewardValueMinor: number;
};

export function requiredPaidCupsForFree(freeCupNumber: number): number {
  return Math.max(0, freeCupNumber - 1);
}

export async function loadCupRewardConfig(
  tx: Prisma.TransactionClient,
): Promise<CupRewardConfigSnapshot> {
  const [enabledRaw, freeCupNumberRaw, rewardValueMinorRaw] = await Promise.all([
    getBusinessSetting(tx, BUSINESS_CONFIG_KEYS.CUPS_ENABLED),
    getBusinessSetting(tx, BUSINESS_CONFIG_KEYS.CUPS_FREE_CUP_NUMBER),
    getBusinessSetting(tx, BUSINESS_CONFIG_KEYS.CUPS_REWARD_VALUE_MINOR),
  ]);

  return {
    enabled: Boolean(enabledRaw),
    freeCupNumber: Number(freeCupNumberRaw),
    rewardValueMinor: Number(rewardValueMinorRaw),
  };
}
