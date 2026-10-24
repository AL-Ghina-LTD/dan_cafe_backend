import { randomUUID } from 'node:crypto';

import {
  CupRewardTransactionType,
  type Prisma,
} from '@prisma/client-organization';

import { CupRewardError } from './errors';
import type { CupRewardConfigSnapshot } from './cupRewardConfig';
import {
  ensureCustomerCupRewardAccount,
  lockCustomerCupRewardAccount,
} from './cupRewardAccount.service';

export async function redeemCupRewardForOrder(
  tx: Prisma.TransactionClient,
  input: {
    orderId: string;
    customerUserId: string;
    config: CupRewardConfigSnapshot;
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
      'No free cup reward is available',
    );
  }

  const availableAfter = locked.availableFreeCups - 1;

  await tx.customerCupRewardAccount.update({
    where: { customerUserId: input.customerUserId },
    data: { availableFreeCups: availableAfter },
  });

  try {
    await tx.cupRewardTransaction.create({
      data: {
        id: randomUUID(),
        customerUserId: input.customerUserId,
        type: CupRewardTransactionType.FREE_CUP_REDEEMED,
        progressDelta: 0,
        progressAfter: locked.currentProgress,
        availableFreeCupsDelta: -1,
        availableFreeCupsAfter: availableAfter,
        sourceOrderId: input.orderId,
        configSnapshotJson: input.config as Prisma.InputJsonValue,
      },
    });
  } catch (error) {
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      (error as { code: string }).code === 'P2002'
    ) {
      return;
    }
    throw error;
  }
}
