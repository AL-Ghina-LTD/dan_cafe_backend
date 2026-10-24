import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { LoyaltyTransactionType, OrderStatus } from '@prisma/client-organization';

import { BUSINESS_CONFIG_KEYS } from '../businessConfig/registry';
import { getSurfaceOpenApiDocument } from '../../swagger/openApiSurfaces';
import { calculateEarnPoints } from './loyaltyEarnConfig';
import { getCustomerLoyaltySummary } from './getCustomerLoyaltySummary.service';
import { listCustomerLoyaltyTransactions } from './listCustomerLoyaltyTransactions.service';
import { processOrderLoyaltyEarn } from './processOrderLoyaltyEarn.service';
import {
  buildStandaloneLoyaltyPrisma,
  defaultLoyaltyEnabledSettings,
  loyaltyOrderRow,
} from './loyaltyTestMock';

const CUSTOMER_ID = '11111111-1111-4111-8111-111111111111';

describe('loyalty L4', () => {
  it('calculateEarnPoints: floor and block multiplier', () => {
    const config = { enabled: true, spendAmountMinor: 500, pointsPerSpendBlock: 1 };
    assert.equal(calculateEarnPoints({ config, eligibleAmountMinor: 499 }), 0);
    assert.equal(calculateEarnPoints({ config, eligibleAmountMinor: 500 }), 1);
    assert.equal(calculateEarnPoints({ config, eligibleAmountMinor: 2700 }), 5);
    assert.equal(
      calculateEarnPoints({
        config: { ...config, pointsPerSpendBlock: 2 },
        eligibleAmountMinor: 1000,
      }),
      4,
    );
  });

  it('calculateEarnPoints: disabled and below threshold', () => {
    const config = { enabled: false, spendAmountMinor: 500, pointsPerSpendBlock: 1 };
    assert.equal(calculateEarnPoints({ config, eligibleAmountMinor: 10_000 }), 0);
    assert.equal(
      calculateEarnPoints({
        config: { enabled: true, spendAmountMinor: 500, pointsPerSpendBlock: 1 },
        eligibleAmountMinor: 499,
      }),
      0,
    );
  });

  it('COMPLETED order earns configured points with snapshot and wallet', async () => {
    const prisma = buildStandaloneLoyaltyPrisma();
    const now = new Date();
    const order = loyaltyOrderRow({ totalAmountMinor: 2700 });

    const result = await prisma.$transaction(async (tx) => {
      return processOrderLoyaltyEarn(tx, order, now);
    });

    assert.equal(result.pointsEarned, 5);
    assert.equal(prisma.__loyalty.transactions.length, 1);
    const txRow = prisma.__loyalty.transactions[0];
    assert.equal(txRow.type, LoyaltyTransactionType.EARN);
    assert.equal(txRow.eligibleAmountMinor, 2700);
    assert.deepEqual(txRow.earnConfigSnapshotJson, {
      enabled: true,
      spendAmountMinor: 500,
      pointsPerSpendBlock: 1,
    });
    assert.equal(prisma.__loyalty.wallets[0]?.pointsBalance, 5);
  });

  it('non-COMPLETED order earns nothing via processOrderLoyaltyEarn', async () => {
    const prisma = buildStandaloneLoyaltyPrisma();
    for (const status of [OrderStatus.CONFIRMED, OrderStatus.PREPARING, OrderStatus.READY]) {
      const result = await prisma.$transaction(async (tx) =>
        processOrderLoyaltyEarn(
          tx,
          loyaltyOrderRow({ status, totalAmountMinor: 10_000 }),
          new Date(),
        ),
      );
      assert.equal(result.pointsEarned, 0);
      assert.equal(result.loyaltyProcessed, false);
    }
    assert.equal(prisma.__loyalty.transactions.length, 0);
  });

  it('loyalty disabled: zero points, no EARN row, still processed marker via claim', async () => {
    const settings = defaultLoyaltyEnabledSettings();
    settings.set(BUSINESS_CONFIG_KEYS.LOYALTY_ENABLED, { valueJson: false });
    const prisma = buildStandaloneLoyaltyPrisma({ settings });
    const now = new Date();

    const result = await prisma.$transaction(async (tx) =>
      processOrderLoyaltyEarn(tx, loyaltyOrderRow({ totalAmountMinor: 5000 }), now),
    );

    assert.equal(result.pointsEarned, 0);
    assert.equal(prisma.__loyalty.transactions.length, 0);
  });

  it('same order cannot earn twice (idempotent second call)', async () => {
    const prisma = buildStandaloneLoyaltyPrisma();
    const now = new Date();
    const order = loyaltyOrderRow({ totalAmountMinor: 1000 });

    await prisma.$transaction(async (tx) => {
      await processOrderLoyaltyEarn(tx, order, now);
      order.loyaltyProcessedAt = now;
      const second = await processOrderLoyaltyEarn(tx, order, now);
      assert.equal(second.pointsEarned, 2);
      assert.equal(second.loyaltyProcessed, true);
    });

    assert.equal(prisma.__loyalty.transactions.length, 1);
  });

  it('two orders update same wallet correctly', async () => {
    const prisma = buildStandaloneLoyaltyPrisma({
      orders: {
        'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa': {
          status: OrderStatus.COMPLETED,
          loyaltyProcessedAt: null,
        },
        'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb': {
          status: OrderStatus.COMPLETED,
          loyaltyProcessedAt: null,
        },
      },
    });
    const now = new Date();

    await prisma.$transaction(async (tx) => {
      const orderA = loyaltyOrderRow({
        id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        totalAmountMinor: 1000,
      });
      await processOrderLoyaltyEarn(tx, orderA, now);
      orderA.loyaltyProcessedAt = now;

      const orderB = loyaltyOrderRow({
        id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
        totalAmountMinor: 1500,
      });
      await processOrderLoyaltyEarn(tx, orderB, now);
    });

    assert.equal(prisma.__loyalty.transactions.length, 2);
    assert.equal(prisma.__loyalty.wallets[0]?.pointsBalance, 5);
  });

  it('wallet created lazily on first earn', async () => {
    const prisma = buildStandaloneLoyaltyPrisma();
    assert.equal(prisma.__loyalty.wallets.length, 0);
    await prisma.$transaction(async (tx) =>
      processOrderLoyaltyEarn(tx, loyaltyOrderRow({ totalAmountMinor: 500 }), new Date()),
    );
    assert.equal(prisma.__loyalty.wallets.length, 1);
    assert.equal(prisma.__loyalty.wallets[0]?.pointsBalance, 1);
  });

  it('customer GET balance summary', async () => {
    const prisma = buildStandaloneLoyaltyPrisma({
      wallets: [{ customerUserId: CUSTOMER_ID, pointsBalance: 25 }],
    });
    const summary = await getCustomerLoyaltySummary({
      organizationPrisma: prisma,
      customerUserId: CUSTOMER_ID,
    });
    assert.equal(summary.pointsBalance, 25);
    assert.equal(summary.enabled, true);
    assert.equal(summary.earningEnabled, true);
    assert.equal(summary.spendAmountMinor, 500);
    assert.equal(summary.pointsPerSpendBlock, 1);
  });

  it('customer GET history paginated newest first', async () => {
    const prisma = buildStandaloneLoyaltyPrisma({
      transactions: [
        {
          id: 'tx-1',
          customerUserId: CUSTOMER_ID,
          type: LoyaltyTransactionType.EARN,
          pointsDelta: 1,
          balanceAfter: 1,
          sourceOrderId: 'order-1',
          eligibleAmountMinor: 500,
          earnConfigSnapshotJson: {},
          createdAt: new Date('2026-01-01T10:00:00Z'),
        },
        {
          id: 'tx-2',
          customerUserId: CUSTOMER_ID,
          type: LoyaltyTransactionType.EARN,
          pointsDelta: 2,
          balanceAfter: 3,
          sourceOrderId: 'order-2',
          eligibleAmountMinor: 1000,
          earnConfigSnapshotJson: {},
          createdAt: new Date('2026-01-02T10:00:00Z'),
        },
      ],
    });

    const list = await listCustomerLoyaltyTransactions({
      organizationPrisma: prisma,
      customerUserId: CUSTOMER_ID,
      page: 1,
      limit: 10,
    });
    assert.equal(list.total, 2);
    assert.equal(list.items[0]?.id, 'tx-2');
    assert.equal(list.items[0]?.orderNumber, 'DC-TEST-001');
    assert.ok(!('earnConfigSnapshotJson' in (list.items[0] ?? {})));
  });

  it('customer swagger exposes loyalty endpoints', () => {
    const paths = Object.keys(getSurfaceOpenApiDocument('customer').paths);
    assert.ok(paths.includes('/api/loyalty'));
    assert.ok(paths.includes('/api/loyalty/transactions'));
  });

  it('ERP membership lookup schema includes pointsBalance', () => {
    const schema = getSurfaceOpenApiDocument('erp').components?.schemas?.StaffMembershipLookupPublic as
      | { required?: string[] }
      | undefined;
    assert.ok(schema?.required?.includes('pointsBalance'));
  });
});
