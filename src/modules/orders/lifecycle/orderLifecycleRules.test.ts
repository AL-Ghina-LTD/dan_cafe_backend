import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  BranchAcceptanceStatus,
  OrderStatus,
  PaymentStatus,
  type Order,
} from '@prisma/client-organization';

import {
  canCustomerDirectCancel,
  canCustomerRequestCancellation,
  canStaffAcceptOrder,
  isWithinDirectCancelWindow,
} from './orderLifecycleRules';
import { ORDER_DIRECT_CANCEL_WINDOW_MS } from './constants';

function order(partial: Partial<Order>): Order {
  const now = new Date();
  return {
    id: 'o1',
    orderNumber: 'DC-1',
    customerUserId: 'c1',
    branchId: 'b1',
    status: OrderStatus.PENDING,
    paymentStatus: PaymentStatus.PAID,
    branchAcceptanceStatus: BranchAcceptanceStatus.AWAITING_RESPONSE,
    branchResponseDeadlineAt: new Date(now.getTime() + 600_000),
    branchAcceptedAt: null,
    branchDeclinedAt: null,
    branchResponseMissedAt: null,
    currencyCode: 'SAR',
    subtotalAmountMinor: 100,
    totalAmountMinor: 100,
    pickupAt: now,
    branchTimezone: 'UTC',
    branchCode: 'B',
    branchNameEn: 'B',
    branchNameAr: 'B',
    customerNote: null,
    cancelledAt: null,
    cancellationReason: null,
    paidAt: now,
    refundOutcome: null,
    stockRestoredAt: null,
    loyaltyProcessedAt: null,
    loyaltyPointsRedeemed: 0,
    loyaltyDiscountMinor: 0,
    loyaltyRedemptionConfigSnapshotJson: null,
    loyaltyRedemptionRestoredAt: null,
    cupProcessedAt: null,
    cupRewardUsed: false,
    cupRewardDiscountMinor: 0,
    cupRewardGrantId: null,
    cupRewardValueMinor: 0,
    cupRewardConfigSnapshotJson: null,
    cupRewardRestoredAt: null,
    pickupQrToken: null,
    pickupQrTokenHash: null,
    pickupQrConsumedAt: null,
    createdAt: now,
    updatedAt: now,
    ...partial,
  };
}

describe('orderLifecycleRules', () => {
  it('direct cancel window is 3 minutes', () => {
    const created = new Date('2026-01-01T12:00:00.000Z');
    assert.equal(
      isWithinDirectCancelWindow(created, new Date(created.getTime() + ORDER_DIRECT_CANCEL_WINDOW_MS)),
      true,
    );
    assert.equal(
      isWithinDirectCancelWindow(created, new Date(created.getTime() + ORDER_DIRECT_CANCEL_WINDOW_MS + 1)),
      false,
    );
  });

  it('can direct cancel within window when awaiting response', () => {
    const now = new Date();
    const o = order({ createdAt: now });
    assert.equal(canCustomerDirectCancel(o, now, null), true);
  });

  it('cannot direct cancel after window', () => {
    const created = new Date(Date.now() - ORDER_DIRECT_CANCEL_WINDOW_MS - 1000);
    const o = order({ createdAt: created });
    assert.equal(canCustomerDirectCancel(o, new Date(), null), false);
    assert.equal(canCustomerRequestCancellation(o, new Date(), null), true);
  });

  it('staff cannot accept expired deadline', () => {
    const now = new Date();
    const o = order({
      branchResponseDeadlineAt: new Date(now.getTime() - 1000),
    });
    assert.equal(canStaffAcceptOrder(o, now), false);
  });
});
