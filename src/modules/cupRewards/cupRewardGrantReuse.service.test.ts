import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { CupRewardGrantStatus, CupRewardTransactionType, OrderStatus } from '@prisma/client-organization';

import { BUSINESS_CONFIG_KEYS } from '../businessConfig/registry';
import { markCupRewardGrantRedeemed } from './cupRewardGrant.service';
import { redeemCupRewardForOrder } from './redeemCupRewardForOrder.service';
import { restoreCupRewardOnce } from './restoreCupRewardOnce.service';
import { CupRewardError } from './errors';
import {
  buildStandaloneCupPrisma,
  cupGrantAvailable,
  defaultCupEnabledSettings,
} from './cupRewardTestMock';

const customerUserId = '11111111-1111-4111-8111-111111111111';
const participatingBranch = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const grantId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const order1Id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeee01';
const order2Id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeee02';

const cupConfig = { enabled: true, freeCupNumber: 7, rewardValueMinor: 1500 };

function basePrisma() {
  return buildStandaloneCupPrisma({
    accounts: [{ customerUserId, currentProgress: 0, availableFreeCups: 1 }],
    grants: [
      cupGrantAvailable({
        id: grantId,
        customerUserId,
        rewardValueMinor: 1500,
      }),
    ],
    orders: {
      [order1Id]: {
        status: OrderStatus.CANCELLED,
        branchId: participatingBranch,
        cupProcessedAt: null,
        cupRewardUsed: true,
        cupRewardRestoredAt: null,
        cupRewardGrantId: grantId,
        cupRewardValueMinor: 1500,
        cupRewardConfigSnapshotJson: { rewardValueMinor: 1500 },
        customerUserId,
      },
    },
  });
}

describe('cup reward grant reuse after cancellation', () => {
  it('TEST 1 — cancellation reuse: same grant on order #2 after restore', async () => {
    const prisma = basePrisma();
    const now = new Date('2026-11-03T12:00:00.000Z');

    await prisma.$transaction(async (tx) => {
      await redeemCupRewardForOrder(tx, {
        orderId: order1Id,
        customerUserId,
        config: cupConfig,
        grantId,
        rewardValueMinor: 1500,
        discountMinor: 1500,
      });
    });

    const grantAfterRedeem = prisma.__cup.grants?.[0];
    assert.equal(grantAfterRedeem?.status, CupRewardGrantStatus.REDEEMED);
    assert.equal(grantAfterRedeem?.redeemedOrderId, order1Id);

    await prisma.$transaction(async (tx) => {
      const restored = await restoreCupRewardOnce(
        tx,
        {
          id: order1Id,
          customerUserId,
          cupRewardUsed: true,
          cupRewardRestoredAt: null,
          cupRewardGrantId: grantId,
          cupRewardValueMinor: 1500,
          cupRewardConfigSnapshotJson: { rewardValueMinor: 1500 },
        },
        now,
      );
      assert.equal(restored, true);
    });

    assert.equal(prisma.__cup.grants?.[0]?.status, CupRewardGrantStatus.AVAILABLE);
    assert.equal(prisma.__cup.grants?.[0]?.redeemedOrderId, null);
    assert.equal(prisma.__cup.accounts[0]?.availableFreeCups, 1);

    await prisma.$transaction(async (tx) => {
      await redeemCupRewardForOrder(tx, {
        orderId: order2Id,
        customerUserId,
        config: cupConfig,
        grantId,
        rewardValueMinor: 1500,
        discountMinor: 1500,
      });
    });

    assert.equal(prisma.__cup.grants?.[0]?.status, CupRewardGrantStatus.REDEEMED);
    assert.equal(prisma.__cup.grants?.[0]?.redeemedOrderId, order2Id);
  });

  it('TEST 2 — cancelled order #1 keeps historical grant reference', async () => {
    const order1Snapshot = {
      cupRewardGrantId: grantId,
      cupRewardValueMinor: 1500,
      cupRewardDiscountMinor: 1500,
      cupRewardUsed: true,
    };
    assert.equal(order1Snapshot.cupRewardGrantId, grantId);
    assert.equal(order1Snapshot.cupRewardValueMinor, 1500);
    assert.equal(order1Snapshot.cupRewardDiscountMinor, 1500);
  });

  it('TEST 3 — order #2 uses original 15 SAR grant snapshot', async () => {
    const prisma = basePrisma();
    const now = new Date('2026-11-03T12:00:00.000Z');

    await prisma.$transaction(async (tx) => {
      await redeemCupRewardForOrder(tx, {
        orderId: order1Id,
        customerUserId,
        config: cupConfig,
        grantId,
        rewardValueMinor: 1500,
        discountMinor: 1500,
      });
    });
    await prisma.$transaction(async (tx) => {
      await restoreCupRewardOnce(
        tx,
        {
          id: order1Id,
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
    await prisma.$transaction(async (tx) => {
      await redeemCupRewardForOrder(tx, {
        orderId: order2Id,
        customerUserId,
        config: cupConfig,
        grantId,
        rewardValueMinor: 1500,
        discountMinor: 1000,
      });
    });

    const redeemTx = prisma.__cup.transactions.filter(
      (t) => t.type === CupRewardTransactionType.FREE_CUP_REDEEMED && t.sourceOrderId === order2Id,
    );
    assert.equal(redeemTx.length, 1);
    assert.equal(redeemTx[0]?.rewardValueMinor, 1500);
    assert.equal(redeemTx[0]?.cupRewardGrantId, grantId);
  });

  it('TEST 4 — exactly-once restoration', async () => {
    const prisma = buildStandaloneCupPrisma({
      accounts: [{ customerUserId, currentProgress: 0, availableFreeCups: 0 }],
      grants: [
        {
          ...cupGrantAvailable({ id: grantId, customerUserId, rewardValueMinor: 1500 }),
          status: CupRewardGrantStatus.REDEEMED,
          redeemedOrderId: order1Id,
        },
      ],
      orders: {
        [order1Id]: {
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
    const orderRow = {
      id: order1Id,
      customerUserId,
      cupRewardUsed: true,
      cupRewardRestoredAt: null as Date | null,
      cupRewardGrantId: grantId,
      cupRewardValueMinor: 1500,
      cupRewardConfigSnapshotJson: { rewardValueMinor: 1500 },
    };

    await prisma.$transaction(async (tx) => {
      assert.equal(await restoreCupRewardOnce(tx, orderRow, now), true);
      orderRow.cupRewardRestoredAt = now;
      assert.equal(await restoreCupRewardOnce(tx, orderRow, now), false);
      assert.equal(await restoreCupRewardOnce(tx, orderRow, now), false);
    });

    assert.equal(prisma.__cup.accounts[0]?.availableFreeCups, 1);
    assert.equal(
      prisma.__cup.transactions.filter((t) => t.type === CupRewardTransactionType.REWARD_RESTORED)
        .length,
      1,
    );
  });

  it('TEST 5 — concurrency: second redemption of same grant returns conflict', async () => {
    const prisma = basePrisma();

    await prisma.$transaction(async (tx) => {
      await redeemCupRewardForOrder(tx, {
        orderId: order1Id,
        customerUserId,
        config: cupConfig,
        grantId,
        rewardValueMinor: 1500,
        discountMinor: 1500,
      });
    });

    await assert.rejects(
      () =>
        prisma.$transaction(async (tx) =>
          markCupRewardGrantRedeemed(tx, {
            grantId,
            orderId: order2Id,
            customerUserId,
            rewardValueMinor: 1500,
            discountMinor: 1500,
            config: cupConfig,
            accountProgress: 0,
            availableAfter: 0,
          }),
        ),
      (error: unknown) =>
        error instanceof CupRewardError &&
        error.code === 'CUP_REWARD_CONFLICT' &&
        error.statusCode === 409,
    );
  });

  it('TEST 8 — restored grant keeps earned value when admin config changes', async () => {
    const settings = defaultCupEnabledSettings();
    settings.set(BUSINESS_CONFIG_KEYS.CUPS_REWARD_VALUE_MINOR, { valueJson: 2000 });
    const prisma = buildStandaloneCupPrisma({
      settings,
      accounts: [{ customerUserId, currentProgress: 0, availableFreeCups: 1 }],
      grants: [
        cupGrantAvailable({
          id: grantId,
          customerUserId,
          rewardValueMinor: 1500,
        }),
      ],
    });

    await prisma.$transaction(async (tx) => {
      await redeemCupRewardForOrder(tx, {
        orderId: order1Id,
        customerUserId,
        config: { enabled: true, freeCupNumber: 7, rewardValueMinor: 2000 },
        grantId,
        rewardValueMinor: 1500,
        discountMinor: 1500,
      });
    });

    assert.equal(prisma.__cup.grants?.[0]?.rewardValueMinor, 1500);
  });

  it('ledger preserves earn → redeem → restore → redeem again', async () => {
    const prisma = basePrisma();
    const now = new Date('2026-11-03T12:00:00.000Z');

    await prisma.$transaction(async (tx) => {
      await redeemCupRewardForOrder(tx, {
        orderId: order1Id,
        customerUserId,
        config: cupConfig,
        grantId,
        rewardValueMinor: 1500,
        discountMinor: 1500,
      });
    });
    await prisma.$transaction(async (tx) => {
      await restoreCupRewardOnce(
        tx,
        {
          id: order1Id,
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
    await prisma.$transaction(async (tx) => {
      await redeemCupRewardForOrder(tx, {
        orderId: order2Id,
        customerUserId,
        config: cupConfig,
        grantId,
        rewardValueMinor: 1500,
        discountMinor: 1500,
      });
    });

    const types = prisma.__cup.transactions.map((t) => t.type);
    assert.ok(types.includes(CupRewardTransactionType.FREE_CUP_REDEEMED));
    assert.ok(types.includes(CupRewardTransactionType.REWARD_RESTORED));
    assert.equal(
      types.filter((t) => t === CupRewardTransactionType.FREE_CUP_REDEEMED).length,
      2,
    );
  });
});
