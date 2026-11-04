import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { CupRewardGrantStatus, CupRewardTransactionType, OrderStatus } from '@prisma/client-organization';

import { BUSINESS_CONFIG_KEYS } from '../businessConfig/registry';
import { getCustomerCupRewardSummary } from './getCustomerCupRewardSummary.service';
import { processOrderCupStampEarn } from './processOrderCupStampEarn.service';
import { restoreCupRewardOnce } from './restoreCupRewardOnce.service';
import { resolveCupRewardRedemption } from './validateCupRewardRedemption';
import { CupRewardError } from './errors';
import {
  buildStandaloneCupPrisma,
  cupGrantAvailable,
  cupOrderRow,
  defaultCupEnabledSettings,
} from './cupRewardTestMock';

const customerUserId = '11111111-1111-4111-8111-111111111111';
const participatingBranch = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const nonParticipatingBranch = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

describe('cup rewards SAR value correction', () => {
  it('global cups OFF + participating branch → no stamp', async () => {
    const settings = defaultCupEnabledSettings();
    settings.set(BUSINESS_CONFIG_KEYS.CUPS_ENABLED, { valueJson: false });
    const prisma = buildStandaloneCupPrisma({ settings });
    await prisma.$transaction(async (tx) => {
      const result = await processOrderCupStampEarn(tx, cupOrderRow(), new Date());
      assert.equal(result.stampEarned, false);
    });
    assert.equal(prisma.__cup.transactions.length, 0);
  });

  it('global cups ON + branch OFF → no stamp', async () => {
    const prisma = buildStandaloneCupPrisma({
      branches: new Map([[participatingBranch, { cupRewardsEnabled: false }]]),
    });
    await prisma.$transaction(async (tx) => {
      const result = await processOrderCupStampEarn(tx, cupOrderRow(), new Date());
      assert.equal(result.stampEarned, false);
    });
    assert.equal(prisma.__cup.transactions.length, 0);
  });

  it('one stamp per completed order at participating branch', async () => {
    const prisma = buildStandaloneCupPrisma();
    await prisma.$transaction(async (tx) => {
      const result = await processOrderCupStampEarn(tx, cupOrderRow(), new Date());
      assert.equal(result.stampEarned, true);
    });
    assert.equal(prisma.__cup.transactions.length, 1);
    assert.equal(prisma.__cup.accounts[0]?.currentProgress, 1);
  });

  it('target reached creates grant with configured reward value snapshot', async () => {
    const prisma = buildStandaloneCupPrisma({
      accounts: [
        {
          customerUserId,
          currentProgress: 5,
          availableFreeCups: 0,
        },
      ],
    });
    await prisma.$transaction(async (tx) => {
      await processOrderCupStampEarn(tx, cupOrderRow(), new Date());
    });
    assert.equal(prisma.__cup.accounts[0]?.currentProgress, 0);
    assert.equal(prisma.__cup.accounts[0]?.availableFreeCups, 1);
    assert.equal(prisma.__cup.grants?.length, 1);
    assert.equal(prisma.__cup.grants?.[0]?.rewardValueMinor, 1500);
  });

  it('admin reward value change preserves older grant value', async () => {
    const settings = defaultCupEnabledSettings();
    settings.set(BUSINESS_CONFIG_KEYS.CUPS_REWARD_VALUE_MINOR, { valueJson: 2000 });
    const prisma = buildStandaloneCupPrisma({
      settings,
      accounts: [{ customerUserId, currentProgress: 0, availableFreeCups: 1 }],
      grants: [
        cupGrantAvailable({
          id: 'grant-old',
          customerUserId,
          rewardValueMinor: 1500,
          earnedAt: new Date('2026-01-01T00:00:00.000Z'),
        }),
      ],
    });
    const summary = await getCustomerCupRewardSummary({
      organizationPrisma: prisma,
      customerUserId,
    });
    assert.equal(summary.nextRewardValue, '15.00');
    assert.equal(summary.availableRewards, 1);
  });

  it('FIFO redemption uses oldest grant first', async () => {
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
          rewardValueMinor: 2000,
          earnedAt: new Date('2026-02-01T00:00:00.000Z'),
        }),
      ],
    });
    await prisma.$transaction(async (tx) => {
      const resolved = await resolveCupRewardRedemption(tx, {
        useCupReward: true,
        config: { enabled: true, freeCupNumber: 7, rewardValueMinor: 2000 },
        branchCupRewardsEnabled: true,
        customerUserId,
        orderSubtotalMinor: 2500,
      });
      assert.equal(resolved?.grantId, 'grant-a');
      assert.equal(resolved?.discountMinor, 1500);
    });
  });

  it('15 SAR reward on 25 SAR order → 15 discount', async () => {
    const prisma = buildStandaloneCupPrisma({
      accounts: [{ customerUserId, currentProgress: 0, availableFreeCups: 1 }],
      grants: [
        cupGrantAvailable({
          id: 'grant-1',
          customerUserId,
          rewardValueMinor: 1500,
        }),
      ],
    });
    await prisma.$transaction(async (tx) => {
      const resolved = await resolveCupRewardRedemption(tx, {
        useCupReward: true,
        config: { enabled: true, freeCupNumber: 7, rewardValueMinor: 1500 },
        branchCupRewardsEnabled: true,
        customerUserId,
        orderSubtotalMinor: 2500,
      });
      assert.equal(resolved?.discountMinor, 1500);
    });
  });

  it('15 SAR reward on 10 SAR order → 10 discount (full reward consumed)', async () => {
    const prisma = buildStandaloneCupPrisma({
      accounts: [{ customerUserId, currentProgress: 0, availableFreeCups: 1 }],
      grants: [
        cupGrantAvailable({
          id: 'grant-1',
          customerUserId,
          rewardValueMinor: 1500,
        }),
      ],
    });
    await prisma.$transaction(async (tx) => {
      const resolved = await resolveCupRewardRedemption(tx, {
        useCupReward: true,
        config: { enabled: true, freeCupNumber: 7, rewardValueMinor: 1500 },
        branchCupRewardsEnabled: true,
        customerUserId,
        orderSubtotalMinor: 1000,
      });
      assert.equal(resolved?.discountMinor, 1000);
      assert.equal(resolved?.rewardValueMinor, 1500);
    });
  });

  it('resolveCupRewardRedemption rejects non-participating branch', async () => {
    const prisma = buildStandaloneCupPrisma({
      accounts: [{ customerUserId, currentProgress: 0, availableFreeCups: 1 }],
      grants: [
        cupGrantAvailable({ id: 'grant-1', customerUserId, rewardValueMinor: 1500 }),
      ],
    });
    await assert.rejects(
      () =>
        prisma.$transaction(async (tx) =>
          resolveCupRewardRedemption(tx, {
            useCupReward: true,
            config: { enabled: true, freeCupNumber: 7, rewardValueMinor: 1500 },
            branchCupRewardsEnabled: false,
            customerUserId,
            orderSubtotalMinor: 2000,
          }),
        ),
      (error: unknown) =>
        error instanceof CupRewardError &&
        error.code === 'CUP_REWARD_BRANCH_NOT_PARTICIPATING',
    );
  });

  it('restoreCupRewardOnce restores exact grant value once', async () => {
    const grantId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
    const prisma = buildStandaloneCupPrisma({
      accounts: [{ customerUserId, currentProgress: 0, availableFreeCups: 0 }],
      grants: [
        {
          ...cupGrantAvailable({ id: grantId, customerUserId, rewardValueMinor: 1500 }),
          status: CupRewardGrantStatus.REDEEMED,
          redeemedOrderId: 'order-1',
        },
      ],
      orders: {
        'order-1': {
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
      const orderRow = {
        id: 'order-1',
        customerUserId,
        cupRewardUsed: true,
        cupRewardRestoredAt: null as Date | null,
        cupRewardGrantId: grantId,
        cupRewardValueMinor: 1500,
        cupRewardConfigSnapshotJson: { rewardValueMinor: 1500 },
      };
      assert.equal(await restoreCupRewardOnce(tx, orderRow, now), true);
      orderRow.cupRewardRestoredAt = now;
      assert.equal(await restoreCupRewardOnce(tx, orderRow, now), false);
    });
    assert.equal(prisma.__cup.accounts[0]?.availableFreeCups, 1);
    assert.equal(prisma.__cup.grants?.[0]?.status, CupRewardGrantStatus.AVAILABLE);
    assert.equal(prisma.__cup.grants?.[0]?.rewardValueMinor, 1500);
  });

  it('customer summary reflects dynamic target and reward value', async () => {
    const settings = defaultCupEnabledSettings();
    settings.set(BUSINESS_CONFIG_KEYS.CUPS_FREE_CUP_NUMBER, { valueJson: 5 });
    settings.set(BUSINESS_CONFIG_KEYS.CUPS_REWARD_VALUE_MINOR, { valueJson: 1500 });
    const prisma = buildStandaloneCupPrisma({
      settings,
      accounts: [{ customerUserId, currentProgress: 2, availableFreeCups: 0 }],
    });
    const summary = await getCustomerCupRewardSummary({
      organizationPrisma: prisma,
      customerUserId,
    });
    assert.equal(summary.requiredPurchases, 4);
    assert.equal(summary.completedProgress, 2);
    assert.equal(summary.nextRewardValue, '15.00');
  });
});
