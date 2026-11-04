import type { Prisma } from '@prisma/client-organization';

import { CupRewardError } from './errors';
import type { CupRewardConfigSnapshot } from './cupRewardConfig';
import {
  ensureCustomerCupRewardAccount,
  lockCustomerCupRewardAccount,
} from './cupRewardAccount.service';
import { markCupRewardGrantRedeemed } from './cupRewardGrant.service';

export async function redeemCupRewardForOrder(
  tx: Prisma.TransactionClient,
  input: {
    orderId: string;
    customerUserId: string;
    config: CupRewardConfigSnapshot;
    grantId: string;
    rewardValueMinor: number;
    discountMinor: number;
  },
): Promise<void> {
  if (!input.config.enabled) {
    throw new CupRewardError('CUP_REWARD_DISABLED', 400, 'Cup rewards are not enabled');
  }

  await ensureCustomerCupRewardAccount(tx, input.customerUserId);
  const locked = await lockCustomerCupRewardAccount(tx, input.customerUserId);

  if (locked.availableFreeCups <= 0) {
    throw new CupRewardError(
      'CUP_REWARD_NOT_AVAILABLE',
      400,
      'No cup reward is available',
    );
  }

  const availableAfter = locked.availableFreeCups - 1;

  await tx.customerCupRewardAccount.update({
    where: { customerUserId: input.customerUserId },
    data: { availableFreeCups: availableAfter },
  });

  await markCupRewardGrantRedeemed(tx, {
    grantId: input.grantId,
    orderId: input.orderId,
    customerUserId: input.customerUserId,
    rewardValueMinor: input.rewardValueMinor,
    discountMinor: input.discountMinor,
    config: input.config,
    accountProgress: locked.currentProgress,
    availableAfter,
  });
}
