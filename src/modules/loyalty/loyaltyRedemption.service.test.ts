import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { LoyaltyTransactionType, OrderStatus } from '@prisma/client-organization';

import { BUSINESS_CONFIG_KEYS } from '../businessConfig/registry';
import {
  discountMinorForRedemptionPoints,
  maxRedeemablePoints,
  validateRedemptionPoints,
} from './loyaltyRedemptionCalc';
import { LoyaltyError } from './errors';
import { getCustomerLoyaltySummary } from './getCustomerLoyaltySummary.service';
import { processOrderLoyaltyEarn } from './processOrderLoyaltyEarn.service';
import { restoreLoyaltyRedemptionOnce } from './restoreLoyaltyRedemptionOnce.service';
import {
  buildStandaloneLoyaltyPrisma,
  defaultLoyaltyEnabledSettings,
  loyaltyOrderRow,
} from './loyaltyTestMock';

const CUSTOMER_ID = '11111111-1111-4111-8111-111111111111';
const ORDER_ID = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';

function defaultRedemptionSettings() {
  const settings = defaultLoyaltyEnabledSettings();
  settings.set(BUSINESS_CONFIG_KEYS.LOYALTY_REDEMPTION_ENABLED, { valueJson: true });
  settings.set(BUSINESS_CONFIG_KEYS.LOYALTY_REDEMPTION_POINTS, { valueJson: 10 });
  settings.set(BUSINESS_CONFIG_KEYS.LOYALTY_REDEMPTION_VALUE_MINOR, { valueJson: 100 });
  return settings;
}

const redemptionConfig = {
  enabled: true,
  pointsPerBlock: 10,
  valueMinorPerBlock: 100,
};

describe('loyalty L6 redemption', () => {
  it('discount and max redeemable use integer block math', () => {
    assert.equal(discountMinorForRedemptionPoints(50, redemptionConfig), 500);
    assert.equal(
      maxRedeemablePoints({
        pointsBalance: 140,
        orderSubtotalMinor: 2700,
        config: redemptionConfig,
      }),
      140,
    );
    assert.equal(
      maxRedeemablePoints({
        pointsBalance: 1000,
        orderSubtotalMinor: 150,
        config: redemptionConfig,
      }),
      10,
    );
  });

  it('validateRedemptionPoints rejects disabled, invalid blocks, insufficient, exceeds total', () => {
    assert.deepEqual(
      validateRedemptionPoints({
        loyaltyPointsToRedeem: 0,
        pointsBalance: 100,
        orderSubtotalMinor: 1000,
        config: redemptionConfig,
      }),
      { pointsRedeemed: 0, discountMinor: 0 },
    );

    assert.throws(
      () =>
        validateRedemptionPoints({
          loyaltyPointsToRedeem: 10,
          pointsBalance: 100,
          orderSubtotalMinor: 1000,
          config: { ...redemptionConfig, enabled: false },
        }),
      (e: unknown) => e instanceof LoyaltyError && e.code === 'LOYALTY_REDEMPTION_DISABLED',
    );

    assert.throws(
      () =>
        validateRedemptionPoints({
          loyaltyPointsToRedeem: 15,
          pointsBalance: 100,
          orderSubtotalMinor: 1000,
          config: redemptionConfig,
        }),
      (e: unknown) => e instanceof LoyaltyError && e.code === 'LOYALTY_INVALID_REDEMPTION_AMOUNT',
    );

    assert.throws(
      () =>
        validateRedemptionPoints({
          loyaltyPointsToRedeem: 50,
          pointsBalance: 20,
          orderSubtotalMinor: 5000,
          config: redemptionConfig,
        }),
      (e: unknown) => e instanceof LoyaltyError && e.code === 'LOYALTY_INSUFFICIENT_POINTS',
    );

    assert.throws(
      () =>
        validateRedemptionPoints({
          loyaltyPointsToRedeem: 50,
          pointsBalance: 200,
          orderSubtotalMinor: 400,
          config: redemptionConfig,
        }),
      (e: unknown) =>
        e instanceof LoyaltyError && e.code === 'LOYALTY_REDEMPTION_EXCEEDS_ORDER_TOTAL',
    );
  });

  it('customer loyalty summary exposes redemption config', async () => {
    const prisma = buildStandaloneLoyaltyPrisma({ settings: defaultRedemptionSettings() });
    const summary = await getCustomerLoyaltySummary({
      organizationPrisma: prisma,
      customerUserId: CUSTOMER_ID,
    });
    assert.equal(summary.redemptionEnabled, true);
    assert.equal(summary.redemptionPointsPerBlock, 10);
    assert.equal(summary.redemptionValueMinorPerBlock, 100);
  });

  it('COMPLETED order earns on final paid total after redemption discount', async () => {
    const prisma = buildStandaloneLoyaltyPrisma({ settings: defaultRedemptionSettings() });
    const now = new Date();
    const order = loyaltyOrderRow({
      totalAmountMinor: 2200,
      loyaltyPointsRedeemed: 50,
      loyaltyDiscountMinor: 500,
    });

    const result = await prisma.$transaction(async (tx) =>
      processOrderLoyaltyEarn(tx, order, now),
    );

    assert.equal(result.pointsEarned, 4);
  });

  it('restoreLoyaltyRedemptionOnce is idempotent and restores wallet once', async () => {
    const now = new Date();
    const orderRow = {
      id: ORDER_ID,
      customerUserId: CUSTOMER_ID,
      loyaltyPointsRedeemed: 50,
      loyaltyRedemptionRestoredAt: null as Date | null,
      loyaltyRedemptionConfigSnapshotJson: {
        pointsPerBlock: 10,
        valueMinorPerBlock: 100,
      },
    };

    const prismaWithOrders = buildStandaloneLoyaltyPrisma({
      settings: defaultRedemptionSettings(),
      wallets: [{ customerUserId: CUSTOMER_ID, pointsBalance: 90 }],
      orders: {
        [ORDER_ID]: {
          status: OrderStatus.CANCELLED,
          loyaltyProcessedAt: null,
          loyaltyPointsRedeemed: 50,
          loyaltyRedemptionRestoredAt: null,
          loyaltyRedemptionConfigSnapshotJson: orderRow.loyaltyRedemptionConfigSnapshotJson,
          customerUserId: CUSTOMER_ID,
        },
      },
    });

    await prismaWithOrders.$transaction(async (tx) => {
      const first = await restoreLoyaltyRedemptionOnce(tx, orderRow, now);
      orderRow.loyaltyRedemptionRestoredAt = now;
      const second = await restoreLoyaltyRedemptionOnce(tx, orderRow, now);
      assert.equal(first, true);
      assert.equal(second, false);
    });

    assert.equal(prismaWithOrders.__loyalty.wallets[0]?.pointsBalance, 140);
    assert.equal(prismaWithOrders.__loyalty.transactions.length, 1);
    assert.equal(
      prismaWithOrders.__loyalty.transactions[0]?.type,
      LoyaltyTransactionType.REVERSAL,
    );
    assert.equal(prismaWithOrders.__loyalty.transactions[0]?.pointsDelta, 50);
  });

  it('cancelled order with redemption does not earn when not COMPLETED', async () => {
    const prisma = buildStandaloneLoyaltyPrisma({ settings: defaultRedemptionSettings() });
    const result = await prisma.$transaction(async (tx) =>
      processOrderLoyaltyEarn(
        tx,
        loyaltyOrderRow({ status: OrderStatus.CANCELLED, totalAmountMinor: 2200 }),
        new Date(),
      ),
    );
    assert.equal(result.pointsEarned, 0);
    assert.equal(prisma.__loyalty.transactions.length, 0);
  });
});
