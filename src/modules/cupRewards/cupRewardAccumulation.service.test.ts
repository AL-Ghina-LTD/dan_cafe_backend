import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { BranchAcceptanceStatus, CupRewardGrantStatus, OrderStatus } from '@prisma/client-organization';

import { getCustomerCupRewardSummary } from './getCustomerCupRewardSummary.service';
import { processOrderCupStampEarn } from './processOrderCupStampEarn.service';
import {
  buildStandaloneCupPrisma,
  cupGrantAvailable,
  cupOrderRow,
} from './cupRewardTestMock';
import { restoreCupRewardOnce } from './restoreCupRewardOnce.service';

const customerUserId = '11111111-1111-4111-8111-111111111111';
const participatingBranch = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

function orderId(index: number): string {
  return `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`;
}

describe('cup reward accumulation cycle', () => {
  it('accumulates from zero through two stamps toward threshold when not paused', async () => {
    const prisma = buildStandaloneCupPrisma({ accounts: [] });
    const now = new Date();

    for (let i = 1; i <= 2; i += 1) {
      const id = orderId(i);
      prisma.__orders[id] = {
        status: OrderStatus.COMPLETED,
        branchId: participatingBranch,
        cupProcessedAt: null,
        customerUserId,
      };
      await prisma.$transaction(async (tx) => {
        const result = await processOrderCupStampEarn(
          tx,
          cupOrderRow({ id, customerUserId }),
          now,
        );
        assert.equal(result.stampEarned, true);
      });
    }

    assert.equal(prisma.__cup.accounts[0]?.currentProgress, 2);
    assert.equal(prisma.__cup.grants?.length ?? 0, 0);
  });

  it('finalizes expired cup redemption before earn and blocks new stamps after restoration', async () => {
    const staleOrderId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const prisma = buildStandaloneCupPrisma({
      accounts: [{ customerUserId, currentProgress: 0, availableFreeCups: 0 }],
      grants: [],
    });
    const pastDeadline = new Date(Date.now() - 60_000);
    prisma.__orders[staleOrderId] = {
      status: OrderStatus.PENDING,
      branchId: participatingBranch,
      cupProcessedAt: null,
      cupRewardUsed: true,
      customerUserId,
      branchAcceptanceStatus: BranchAcceptanceStatus.AWAITING_RESPONSE,
      branchResponseDeadlineAt: pastDeadline,
      cupRewardGrantId: 'c4a32746-2c02-4a5e-9c6f-1c8250e5c6e2',
      cupRewardValueMinor: 2000,
    };
    prisma.__cup.grants = [
      {
        ...cupGrantAvailable({
          id: 'c4a32746-2c02-4a5e-9c6f-1c8250e5c6e2',
          customerUserId,
          rewardValueMinor: 2000,
        }),
        status: CupRewardGrantStatus.REDEEMED,
        redeemedOrderId: staleOrderId,
      },
    ];

    const earnOrderId = orderId(1);
    prisma.__orders[earnOrderId] = {
      status: OrderStatus.COMPLETED,
      branchId: participatingBranch,
      cupProcessedAt: null,
      customerUserId,
    };

    await prisma.$transaction(async (tx) => {
      const result = await processOrderCupStampEarn(
        tx,
        cupOrderRow({ id: earnOrderId, customerUserId }),
        new Date(),
      );
      assert.equal(result.stampEarned, false);
    });

    assert.equal(prisma.__orders[staleOrderId]?.status, OrderStatus.CANCELLED);
    assert.equal(prisma.__cup.grants?.[0]?.status, CupRewardGrantStatus.AVAILABLE);
    assert.equal(prisma.__cup.accounts[0]?.currentProgress, 0);
    assert.equal(prisma.__cup.accounts[0]?.availableFreeCups, 1);
  });

  it('twelve completed orders without redemption yield only one reward', async () => {
    const prisma = buildStandaloneCupPrisma({ accounts: [] });
    const now = new Date();

    for (let i = 1; i <= 12; i += 1) {
      const id = orderId(i);
      prisma.__orders[id] = {
        status: OrderStatus.COMPLETED,
        branchId: participatingBranch,
        cupProcessedAt: null,
        customerUserId,
      };
      await prisma.$transaction(async (tx) => {
        await processOrderCupStampEarn(
          tx,
          cupOrderRow({ id, customerUserId }),
          now,
        );
      });
    }

    assert.equal(prisma.__cup.grants?.length ?? 0, 1);
    assert.equal(prisma.__cup.accounts[0]?.availableFreeCups, 1);
    assert.equal(prisma.__cup.accounts[0]?.currentProgress, 0);
  });

  it('progress resumes from zero after a redemption order completes', async () => {
    const grantId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
    const redeemOrderId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const prisma = buildStandaloneCupPrisma({
      accounts: [{ customerUserId, currentProgress: 0, availableFreeCups: 0 }],
      grants: [
        {
          ...cupGrantAvailable({
            id: grantId,
            customerUserId,
            rewardValueMinor: 1500,
          }),
          status: CupRewardGrantStatus.REDEEMED,
          redeemedOrderId: redeemOrderId,
        },
      ],
    });
    prisma.__orders[redeemOrderId] = {
      status: OrderStatus.COMPLETED,
      branchId: participatingBranch,
      cupProcessedAt: new Date(),
      cupRewardUsed: true,
      customerUserId,
    };

    const earnOrderId = orderId(99);
    prisma.__orders[earnOrderId] = {
      status: OrderStatus.COMPLETED,
      branchId: participatingBranch,
      cupProcessedAt: null,
      customerUserId,
    };

    await prisma.$transaction(async (tx) => {
      await processOrderCupStampEarn(
        tx,
        cupOrderRow({ id: earnOrderId, customerUserId }),
        new Date(),
      );
    });

    assert.equal(prisma.__cup.accounts[0]?.currentProgress, 1);
    assert.equal(prisma.__cup.grants?.length ?? 0, 1);
    assert.equal(prisma.__cup.grants?.[0]?.status, CupRewardGrantStatus.REDEEMED);
  });

  it('pending redemption order blocks new stamp earning', async () => {
    const redeemOrderId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const prisma = buildStandaloneCupPrisma({
      accounts: [{ customerUserId, currentProgress: 0, availableFreeCups: 0 }],
      grants: [],
    });
    const grantIdPending = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
    prisma.__orders[redeemOrderId] = {
      status: OrderStatus.READY,
      branchId: participatingBranch,
      cupProcessedAt: null,
      cupRewardUsed: true,
      customerUserId,
      cupRewardGrantId: grantIdPending,
    };
    prisma.__cup.grants = [
      {
        ...cupGrantAvailable({
          id: grantIdPending,
          customerUserId,
          rewardValueMinor: 1500,
        }),
        status: CupRewardGrantStatus.REDEEMED,
        redeemedOrderId: redeemOrderId,
      },
    ];

    const earnOrderId = orderId(1);
    prisma.__orders[earnOrderId] = {
      status: OrderStatus.COMPLETED,
      branchId: participatingBranch,
      cupProcessedAt: null,
      customerUserId,
    };

    await prisma.$transaction(async (tx) => {
      const result = await processOrderCupStampEarn(
        tx,
        cupOrderRow({ id: earnOrderId, customerUserId }),
        new Date(),
      );
      assert.equal(result.stampEarned, false);
      assert.equal(result.cupProcessed, true);
    });

    assert.equal(prisma.__cup.accounts[0]?.currentProgress, 0);
    assert.equal(prisma.__cup.transactions.length, 0);
  });

  it('cancelled redemption restores reward and keeps earning paused', async () => {
    const grantId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
    const redeemOrderId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const prisma = buildStandaloneCupPrisma({
      accounts: [{ customerUserId, currentProgress: 0, availableFreeCups: 0 }],
      grants: [
        {
          ...cupGrantAvailable({
            id: grantId,
            customerUserId,
            rewardValueMinor: 1500,
          }),
          status: CupRewardGrantStatus.REDEEMED,
          redeemedOrderId: redeemOrderId,
        },
      ],
      orders: {
        [redeemOrderId]: {
          status: OrderStatus.CANCELLED,
          branchId: participatingBranch,
          cupProcessedAt: null,
          cupRewardUsed: true,
          cupRewardRestoredAt: null,
          cupRewardGrantId: grantId,
          cupRewardValueMinor: 1500,
          customerUserId,
        },
      },
    });

    const now = new Date();
    await prisma.$transaction(async (tx) => {
      await restoreCupRewardOnce(
        tx,
        {
          id: redeemOrderId,
          customerUserId,
          cupRewardUsed: true,
          cupRewardRestoredAt: null,
          cupRewardGrantId: grantId,
          cupRewardValueMinor: 1500,
          cupRewardConfigSnapshotJson: { rewardValueMinor: 1500 },
        },
        now,
      );
    });

    assert.equal(prisma.__cup.grants?.[0]?.status, CupRewardGrantStatus.AVAILABLE);
    assert.equal(prisma.__cup.accounts[0]?.availableFreeCups, 1);

    const earnOrderId = orderId(1);
    prisma.__orders[earnOrderId] = {
      status: OrderStatus.COMPLETED,
      branchId: participatingBranch,
      cupProcessedAt: null,
      customerUserId,
    };

    await prisma.$transaction(async (tx) => {
      const result = await processOrderCupStampEarn(
        tx,
        cupOrderRow({ id: earnOrderId, customerUserId }),
        new Date(),
      );
      assert.equal(result.stampEarned, false);
    });
  });

  it('repeated summary requests do not mint rewards while paused', async () => {
    const prisma = buildStandaloneCupPrisma({
      accounts: [{ customerUserId, currentProgress: 6, availableFreeCups: 1 }],
      grants: [
        cupGrantAvailable({
          id: 'grant-1',
          customerUserId,
          rewardValueMinor: 1500,
        }),
      ],
    });

    for (let i = 0; i < 5; i += 1) {
      const summary = await getCustomerCupRewardSummary({
        organizationPrisma: prisma,
        customerUserId,
      });
      assert.equal(summary.availableRewards, 1);
      assert.equal(summary.completedProgress, 0);
    }

    assert.equal(prisma.__cup.grants?.length ?? 0, 1);
  });

  it('multiple existing available grants block new earning until all redeemed', async () => {
    const prisma = buildStandaloneCupPrisma({
      accounts: [{ customerUserId, currentProgress: 0, availableFreeCups: 2 }],
      grants: [
        cupGrantAvailable({
          id: 'grant-a',
          customerUserId,
          rewardValueMinor: 1500,
          earnedAt: new Date('2026-01-01T00:00:00.000Z'),
        }),
        cupGrantAvailable({
          id: 'grant-b',
          customerUserId,
          rewardValueMinor: 1500,
          earnedAt: new Date('2026-02-01T00:00:00.000Z'),
        }),
      ],
    });

    const earnOrderId = orderId(1);
    prisma.__orders[earnOrderId] = {
      status: OrderStatus.COMPLETED,
      branchId: participatingBranch,
      cupProcessedAt: null,
      customerUserId,
    };

    await prisma.$transaction(async (tx) => {
      const result = await processOrderCupStampEarn(
        tx,
        cupOrderRow({ id: earnOrderId, customerUserId }),
        new Date(),
      );
      assert.equal(result.stampEarned, false);
    });

    assert.equal(prisma.__cup.grants?.length, 2);
    assert.equal(prisma.__cup.accounts[0]?.currentProgress, 0);
  });
});