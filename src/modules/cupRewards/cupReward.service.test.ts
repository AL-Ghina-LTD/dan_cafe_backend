import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { CupRewardTransactionType, OrderStatus } from '@prisma/client-organization';

import { BUSINESS_CONFIG_KEYS } from '../businessConfig/registry';
import { getCustomerCupRewardSummary } from './getCustomerCupRewardSummary.service';
import { processOrderCupStampEarn } from './processOrderCupStampEarn.service';
import { restoreCupRewardOnce } from './restoreCupRewardOnce.service';
import { selectLowestPriceEligibleCupLine } from './selectLowestPriceEligibleCupLine';
import {
  buildStandaloneCupPrisma,
  cupOrderRow,
  defaultCupEnabledSettings,
} from './cupRewardTestMock';

describe('cup rewards C1', () => {
  it('selectLowestPriceEligibleCupLine picks cheapest eligible product', () => {
    const selected = selectLowestPriceEligibleCupLine([
      {
        productId: 'a',
        productNameEn: 'Latte',
        productNameAr: 'Latte',
        unitPriceAmountMinor: 1800,
        isCupRewardEligible: true,
      },
      {
        productId: 'b',
        productNameEn: 'Espresso',
        productNameAr: 'Espresso',
        unitPriceAmountMinor: 1200,
        isCupRewardEligible: true,
      },
      {
        productId: 'c',
        productNameEn: 'Cake',
        productNameAr: 'Cake',
        unitPriceAmountMinor: 900,
        isCupRewardEligible: false,
      },
    ]);
    assert.equal(selected?.productId, 'b');
    assert.equal(selected?.discountMinor, 1200);
  });

  it('cups disabled: completion processes without stamp', async () => {
    const settings = defaultCupEnabledSettings();
    settings.set(BUSINESS_CONFIG_KEYS.CUPS_ENABLED, { valueJson: false });
    const prisma = buildStandaloneCupPrisma({ settings });
    const now = new Date();
    await prisma.$transaction(async (tx) => {
      const result = await processOrderCupStampEarn(tx, cupOrderRow(), now);
      assert.equal(result.stampEarned, false);
      assert.equal(result.cupProcessed, true);
    });
    assert.equal(prisma.__cup.transactions.length, 0);
  });

  it('eligible completed order earns exactly one stamp', async () => {
    const prisma = buildStandaloneCupPrisma();
    const now = new Date();
    await prisma.$transaction(async (tx) => {
      const result = await processOrderCupStampEarn(
        tx,
        cupOrderRow({
          items: [
            { isCupRewardEligibleSnapshot: true },
            { isCupRewardEligibleSnapshot: true },
          ],
        }),
        now,
      );
      assert.equal(result.stampEarned, true);
    });
    assert.equal(prisma.__cup.transactions.length, 1);
    assert.equal(prisma.__cup.transactions[0]?.type, CupRewardTransactionType.STAMP_EARNED);
    assert.equal(prisma.__cup.accounts[0]?.currentProgress, 1);
  });

  it('non-eligible order earns no stamp', async () => {
    const prisma = buildStandaloneCupPrisma();
    await prisma.$transaction(async (tx) => {
      await processOrderCupStampEarn(
        tx,
        cupOrderRow({ items: [{ isCupRewardEligibleSnapshot: false }] }),
        new Date(),
      );
    });
    assert.equal(prisma.__cup.transactions.length, 0);
  });

  it('duplicate completion does not duplicate stamp', async () => {
    const prisma = buildStandaloneCupPrisma();
    const now = new Date();
    const order = cupOrderRow();
    await prisma.$transaction(async (tx) => {
      await processOrderCupStampEarn(tx, order, now);
      order.cupProcessedAt = now;
      const second = await processOrderCupStampEarn(tx, order, now);
      assert.equal(second.stampEarned, true);
    });
    assert.equal(
      prisma.__cup.transactions.filter((t) => t.type === CupRewardTransactionType.STAMP_EARNED)
        .length,
      1,
    );
  });

  it('target reached increments availableFreeCups and resets progress', async () => {
    const prisma = buildStandaloneCupPrisma({
      accounts: [
        {
          customerUserId: '11111111-1111-4111-8111-111111111111',
          currentProgress: 5,
          availableFreeCups: 0,
        },
      ],
    });
    await prisma.$transaction(async (tx) => {
      await processOrderCupStampEarn(tx, cupOrderRow(), new Date());
    });
    const account = prisma.__cup.accounts[0];
    assert.equal(account?.currentProgress, 0);
    assert.equal(account?.availableFreeCups, 1);
  });

  it('customer summary reflects dynamic target', async () => {
    const settings = defaultCupEnabledSettings();
    settings.set(BUSINESS_CONFIG_KEYS.CUPS_FREE_CUP_NUMBER, { valueJson: 5 });
    const prisma = buildStandaloneCupPrisma({
      settings,
      accounts: [
        {
          customerUserId: '11111111-1111-4111-8111-111111111111',
          currentProgress: 2,
          availableFreeCups: 0,
        },
      ],
    });
    const summary = await getCustomerCupRewardSummary({
      organizationPrisma: prisma,
      customerUserId: '11111111-1111-4111-8111-111111111111',
    });
    assert.equal(summary.freeCupNumber, 5);
    assert.equal(summary.requiredPaidCups, 4);
    assert.equal(summary.completedProgress, 2);
    assert.equal(summary.remainingUntilReward, 2);
  });

  it('restoreCupRewardOnce is idempotent', async () => {
    const prisma = buildStandaloneCupPrisma({
      accounts: [
        {
          customerUserId: '11111111-1111-4111-8111-111111111111',
          currentProgress: 0,
          availableFreeCups: 0,
        },
      ],
      orders: {
        'order-1': {
          status: OrderStatus.CANCELLED,
          cupProcessedAt: null,
          cupRewardUsed: true,
          cupRewardRestoredAt: null,
          customerUserId: '11111111-1111-4111-8111-111111111111',
        },
      },
    });
    const now = new Date();
    await prisma.$transaction(async (tx) => {
      const orderRow = {
        id: 'order-1',
        customerUserId: '11111111-1111-4111-8111-111111111111',
        cupRewardUsed: true,
        cupRewardRestoredAt: null as Date | null,
        cupRewardConfigSnapshotJson: { enabled: true, freeCupNumber: 7 },
      };
      const first = await restoreCupRewardOnce(tx, orderRow, now);
      assert.equal(first, true);
      orderRow.cupRewardRestoredAt = now;
      const second = await restoreCupRewardOnce(tx, orderRow, now);
      assert.equal(second, false);
    });
    assert.equal(prisma.__cup.accounts[0]?.availableFreeCups, 1);
    assert.equal(
      prisma.__cup.transactions.filter((t) => t.type === CupRewardTransactionType.REWARD_RESTORED)
        .length,
      1,
    );
  });
});
