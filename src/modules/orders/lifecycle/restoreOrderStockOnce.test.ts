import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  BranchAcceptanceStatus,
  OrderStatus,
  PaymentStatus,
  type Order,
  type OrderItem,
} from '@prisma/client-organization';
import type { Prisma } from '@prisma/client-organization';

import { restoreOrderStockOnce } from './restoreOrderStockOnce';

const ORDER_ID = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const BRANCH_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const PRODUCT_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

function baseOrder(): Order & { items: OrderItem[] } {
  return {
    id: ORDER_ID,
    orderNumber: 'DC-1',
    customerUserId: '11111111-1111-4111-8111-111111111111',
    branchId: BRANCH_ID,
    status: OrderStatus.PENDING,
    paymentStatus: PaymentStatus.PAID,
    branchAcceptanceStatus: BranchAcceptanceStatus.AWAITING_RESPONSE,
    branchResponseDeadlineAt: new Date(),
    branchAcceptedAt: null,
    branchDeclinedAt: null,
    branchResponseMissedAt: null,
    currencyCode: 'SAR',
    subtotalAmountMinor: 100,
    totalAmountMinor: 100,
    pickupAt: new Date(),
    branchTimezone: 'UTC',
    branchCode: 'B1',
    branchNameEn: 'B',
    branchNameAr: 'B',
    customerNote: null,
    cancelledAt: null,
    cancellationReason: null,
    paidAt: new Date(),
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
    createdAt: new Date(),
    updatedAt: new Date(),
    items: [
      {
        id: 'item-1',
        orderId: ORDER_ID,
        productId: PRODUCT_ID,
        productCode: 'P1',
        productNameEn: 'P',
        productNameAr: 'P',
        unitPriceAmountMinor: 100,
        quantity: 2,
        lineTotalAmountMinor: 200,
        sortOrder: 0,
        createdAt: new Date(),
      },
    ],
  };
}

describe('restoreOrderStockOnce', () => {
  it('does not restore inventory in availability-only mode', async () => {
    let restoreCalls = 0;
    const tx = {
      $executeRaw: async () => {
        restoreCalls += 1;
        return 1;
      },
    } as unknown as Prisma.TransactionClient;

    const restored = await restoreOrderStockOnce(tx, baseOrder(), new Date());
    assert.equal(restored, false);
    assert.equal(restoreCalls, 0);
  });
});
