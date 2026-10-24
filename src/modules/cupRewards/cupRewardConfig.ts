import type { Prisma } from '@prisma/client-organization';

import { getBusinessSetting } from '../businessConfig/businessConfig.service';
import { BUSINESS_CONFIG_KEYS } from '../businessConfig/registry';

export type CupRewardConfigSnapshot = {
  enabled: boolean;
  freeCupNumber: number;
};

export function requiredPaidCupsForFree(freeCupNumber: number): number {
  return Math.max(0, freeCupNumber - 1);
}

export async function loadCupRewardConfig(
  tx: Prisma.TransactionClient,
): Promise<CupRewardConfigSnapshot> {
  const [enabledRaw, freeCupNumberRaw] = await Promise.all([
    getBusinessSetting(tx, BUSINESS_CONFIG_KEYS.CUPS_ENABLED),
    getBusinessSetting(tx, BUSINESS_CONFIG_KEYS.CUPS_FREE_CUP_NUMBER),
  ]);

  return {
    enabled: Boolean(enabledRaw),
    freeCupNumber: Number(freeCupNumberRaw),
  };
}
