import { randomUUID } from 'node:crypto';

import {
  CupRewardGrantStatus,
  CupRewardTransactionType,
  type Prisma,
} from '@prisma/client-organization';

import type { CupRewardConfigSnapshot } from './cupRewardConfig';
import type { CupRewardAccountRow } from './cupRewardAccount.service';
import { CupRewardError } from './errors';

export type LockedCupRewardGrant = {
  id: string;
  rewardValueMinor: number;
  configSnapshotJson: unknown;
  earnedAt: Date;
};

export async function countAvailableCupRewardGrants(
  tx: Prisma.TransactionClient,
  customerUserId: string,
): Promise<number> {
  return tx.cupRewardGrant.count({
    where: { customerUserId, status: CupRewardGrantStatus.AVAILABLE },
  });
}

export async function lockOldestAvailableCupRewardGrant(
  tx: Prisma.TransactionClient,
  customerUserId: string,
): Promise<LockedCupRewardGrant | null> {
  const rows = await tx.$queryRaw<
    Array<{
      id: string;
      reward_value_minor: number;
      config_snapshot_json: unknown;
      earned_at: Date;
    }>
  >`
    SELECT id, reward_value_minor, config_snapshot_json, earned_at
    FROM cup_reward_grants
    WHERE customer_user_id = ${customerUserId}::uuid
      AND status = 'AVAILABLE'::"CupRewardGrantStatus"
    ORDER BY earned_at ASC
    LIMIT 1
    FOR UPDATE
  `;
  const row = rows[0];
  if (!row) return null;
  return {
    id: row.id,
    rewardValueMinor: row.reward_value_minor,
    configSnapshotJson: row.config_snapshot_json,
    earnedAt: row.earned_at,
  };
}

export async function createEarnedCupRewardGrants(
  tx: Prisma.TransactionClient,
  input: {
    customerUserId: string;
    count: number;
    config: CupRewardConfigSnapshot;
    sourceOrderId?: string;
    account: CupRewardAccountRow;
    progressAfter: number;
    availableAfter: number;
    progressConsumed: number;
  },
): Promise<void> {
  if (input.count <= 0) return;

  const earnedAt = new Date();
  for (let i = 0; i < input.count; i += 1) {
    const grantId = randomUUID();
    await tx.cupRewardGrant.create({
      data: {
        id: grantId,
        customerUserId: input.customerUserId,
        rewardValueMinor: input.config.rewardValueMinor,
        configSnapshotJson: input.config as Prisma.InputJsonValue,
        earnedAt,
        status: CupRewardGrantStatus.AVAILABLE,
      },
    });
    await tx.cupRewardTransaction.create({
      data: {
        id: randomUUID(),
        customerUserId: input.customerUserId,
        type: CupRewardTransactionType.FREE_CUP_EARNED,
        progressDelta: i === 0 ? -input.progressConsumed : 0,
        progressAfter: input.progressAfter,
        availableFreeCupsDelta: 1,
        availableFreeCupsAfter: input.availableAfter - (input.count - i - 1),
        rewardValueMinor: input.config.rewardValueMinor,
        sourceOrderId: input.sourceOrderId ?? null,
        cupRewardGrantId: grantId,
        configSnapshotJson: input.config as Prisma.InputJsonValue,
      },
    });
  }
}

export async function peekOldestAvailableCupRewardGrant(
  tx: Prisma.TransactionClient,
  customerUserId: string,
): Promise<{ rewardValueMinor: number } | null> {
  const row = await tx.cupRewardGrant.findFirst({
    where: { customerUserId, status: CupRewardGrantStatus.AVAILABLE },
    orderBy: { earnedAt: 'asc' },
    select: { rewardValueMinor: true },
  });
  return row;
}


export async function markCupRewardGrantRedeemed(
  tx: Prisma.TransactionClient,
  input: {
    grantId: string;
    orderId: string;
    customerUserId: string;
    rewardValueMinor: number;
    discountMinor: number;
    config: CupRewardConfigSnapshot;
    accountProgress: number;
    availableAfter: number;
  },
): Promise<void> {
  const updated = await tx.cupRewardGrant.updateMany({
    where: {
      id: input.grantId,
      customerUserId: input.customerUserId,
      status: CupRewardGrantStatus.AVAILABLE,
    },
    data: {
      status: CupRewardGrantStatus.REDEEMED,
      redeemedAt: new Date(),
      redeemedOrderId: input.orderId,
    },
  });
  if (updated.count !== 1) {
    throw new CupRewardError(
      'CUP_REWARD_CONFLICT',
      409,
      'Cup reward is no longer available for this order',
    );
  }

  try {
    await tx.cupRewardTransaction.create({
      data: {
        id: randomUUID(),
        customerUserId: input.customerUserId,
        type: CupRewardTransactionType.FREE_CUP_REDEEMED,
        progressDelta: 0,
        progressAfter: input.accountProgress,
        availableFreeCupsDelta: -1,
        availableFreeCupsAfter: input.availableAfter,
        rewardValueMinor: input.rewardValueMinor,
        sourceOrderId: input.orderId,
        cupRewardGrantId: input.grantId,
        configSnapshotJson: {
          ...input.config,
          appliedDiscountMinor: input.discountMinor,
        } as Prisma.InputJsonValue,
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

export async function restoreCupRewardGrant(
  tx: Prisma.TransactionClient,
  input: {
    grantId: string;
    orderId: string;
    customerUserId: string;
    rewardValueMinor: number;
    configSnapshotJson: unknown;
    accountProgress: number;
    availableAfter: number;
  },
): Promise<boolean> {
  const updated = await tx.cupRewardGrant.updateMany({
    where: {
      id: input.grantId,
      customerUserId: input.customerUserId,
      status: CupRewardGrantStatus.REDEEMED,
      redeemedOrderId: input.orderId,
    },
    data: {
      status: CupRewardGrantStatus.AVAILABLE,
      redeemedAt: null,
      redeemedOrderId: null,
    },
  });
  if (updated.count !== 1) {
    return false;
  }

  await tx.cupRewardTransaction.create({
    data: {
      id: randomUUID(),
      customerUserId: input.customerUserId,
      type: CupRewardTransactionType.REWARD_RESTORED,
      progressDelta: 0,
      progressAfter: input.accountProgress,
      availableFreeCupsDelta: 1,
      availableFreeCupsAfter: input.availableAfter,
      rewardValueMinor: input.rewardValueMinor,
      sourceOrderId: input.orderId,
      cupRewardGrantId: input.grantId,
      configSnapshotJson: input.configSnapshotJson ?? undefined,
    },
  });

  return true;
}
