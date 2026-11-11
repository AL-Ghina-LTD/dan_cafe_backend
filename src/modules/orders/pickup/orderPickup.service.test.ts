import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';
import {
  BranchAcceptanceStatus,
  OrderStatus,
  PaymentStatus,
} from '@prisma/client-organization';

import {
  attachCupMockToTx,
  defaultCupEnabledSettings,
  type CupMockState,
} from '../../cupRewards/cupRewardTestMock';
import {
  attachLoyaltyMockToTx,
  defaultLoyaltyEnabledSettings,
  type LoyaltyMockState,
} from '../../loyalty/loyaltyTestMock';
import { BUSINESS_CONFIG_KEYS } from '../../businessConfig/registry';
import { OrderError } from '../errors';
import { confirmAdminOrderPickup } from './confirmOrderPickup.service';
import {
  createPickupQrTokenPair,
  generatePickupQrToken,
  hashPickupQrToken,
  PICKUP_QR_TOKEN_PREFIX,
} from './pickupQrToken';

const ORDER_ID = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const BRANCH_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const OTHER_BRANCH = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

function staffEmployee(branches: string[]) {
  return { userId: 'emp', roles: ['EMPLOYEE'], assignedBranchIds: branches, isOrganizationAdmin: false };
}

function readyOrder(overrides: Record<string, unknown> = {}) {
  const now = new Date();
  const pair = createPickupQrTokenPair();
  return {
    id: ORDER_ID,
    orderNumber: 'DC-261014-000001',
    customerUserId: '11111111-1111-4111-8111-111111111111',
    branchId: BRANCH_ID,
    status: OrderStatus.READY,
    paymentStatus: PaymentStatus.PAID,
    branchAcceptanceStatus: BranchAcceptanceStatus.ACCEPTED,
    branchResponseDeadlineAt: new Date(now.getTime() + 600_000),
    branchAcceptedAt: now,
    branchDeclinedAt: null,
    branchResponseMissedAt: null,
    cancelledAt: null,
    cancellationReason: null,
    currencyCode: 'SAR',
    subtotalAmountMinor: 1000,
    totalAmountMinor: 1000,
    pickupAt: now,
    branchTimezone: 'UTC',
    branchCode: 'B1',
    branchNameEn: 'Branch',
    branchNameAr: 'Branch',
    customerNote: null,
    paidAt: now,
    refundOutcome: null,
    stockRestoredAt: null,
    createdAt: now,
    updatedAt: now,
    statusEvents: [],
    cancellationRequest: null,
    loyaltyProcessedAt: null,
    cupProcessedAt: null,
    cupRewardUsed: false,
    pickupQrToken: pair.token,
    pickupQrTokenHash: pair.tokenHash,
    pickupQrConsumedAt: null,
    items: [
      {
        id: 'item-1',
        orderId: ORDER_ID,
        productId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
        productCode: 'LATTE',
        productNameEn: 'Latte',
        productNameAr: 'Latte',
        unitPriceAmountMinor: 1000,
        quantity: 1,
        lineTotalAmountMinor: 1000,
        sortOrder: 0,
        createdAt: now,
      },
    ],
    ...overrides,
  };
}

function buildPickupMock(initial: Record<string, unknown>) {
  let order: Record<string, unknown> = { ...initial };
  const statusEvents: Array<Record<string, unknown>> = [];
  const loyaltyState: LoyaltyMockState = {
    settings: defaultLoyaltyEnabledSettings(),
    wallets: [],
    transactions: [],
  };
  const cupSettings = defaultCupEnabledSettings();
  cupSettings.set(BUSINESS_CONFIG_KEYS.CUPS_ENABLED, { valueJson: false });
  const cupState: CupMockState = {
    settings: cupSettings,
    accounts: [],
    transactions: [],
  };

  const tx: Record<string, unknown> = {
    $queryRaw: async () => [{ id: order.id }],
    order: {
      findUnique: async () => ({
        ...order,
        items: order.items ?? [],
        statusEvents: order.statusEvents ?? statusEvents,
        cancellationRequest: order.cancellationRequest ?? null,
      }),
      updateMany: async (args: {
        where: Record<string, unknown>;
        data: Record<string, unknown>;
      }) => {
        const where = args.where as {
          id?: string;
          status?: OrderStatus;
          branchAcceptanceStatus?: BranchAcceptanceStatus;
          pickupQrConsumedAt?: null;
        };
        if (where.id !== order.id) {
          return { count: 0 };
        }
        if (where.status !== undefined && where.status !== order.status) {
          return { count: 0 };
        }
        if (
          where.branchAcceptanceStatus !== undefined &&
          where.branchAcceptanceStatus !== order.branchAcceptanceStatus
        ) {
          return { count: 0 };
        }
        if (where.pickupQrConsumedAt === null && order.pickupQrConsumedAt != null) {
          return { count: 0 };
        }
        order = { ...order, ...args.data };
        return { count: 1 };
      },
    },
    orderStatusEvent: {
      create: async (args: { data: Record<string, unknown> }) => {
        statusEvents.push(args.data);
        return args.data;
      },
    },
    notificationOutbox: {
      findUnique: async () => null,
      create: async (args: { data: Record<string, unknown> }) => args.data,
    },
  };

  attachLoyaltyMockToTx(tx, loyaltyState);
  attachCupMockToTx(tx, cupState);

  return {
    $transaction: async (fn: (inner: typeof tx) => Promise<unknown>) => fn(tx),
    getOrder: () => order,
  } as unknown as OrganizationPrismaClient & { getOrder: () => Record<string, unknown> };
}

describe('Pickup QR tokens', () => {
  it('generates unique DCQ1 tokens and stable hashes', () => {
    const a = generatePickupQrToken();
    const b = generatePickupQrToken();
    assert.ok(a.startsWith(PICKUP_QR_TOKEN_PREFIX));
    assert.notEqual(a, b);
    assert.equal(hashPickupQrToken(a), hashPickupQrToken(a));
    assert.notEqual(hashPickupQrToken(a), hashPickupQrToken(b));
  });
});

describe('Confirm order pickup', () => {
  it('READY → COMPLETED and consumes QR', async () => {
    const base = readyOrder();
    const prisma = buildPickupMock(base);
    const token = base.pickupQrToken as string;
    const result = await confirmAdminOrderPickup({
      organizationPrisma: prisma,
      staff: staffEmployee([BRANCH_ID]),
      orderIdParam: ORDER_ID,
      pickupQrTokenRaw: token,
    });
    assert.equal(result.order.status, 'COMPLETED');
    assert.ok(prisma.getOrder().pickupQrConsumedAt);
  });

  it('rejects PREPARING order', async () => {
    const base = readyOrder({ status: OrderStatus.PREPARING });
    const prisma = buildPickupMock(base);
    await assert.rejects(
      () =>
        confirmAdminOrderPickup({
          organizationPrisma: prisma,
          staff: staffEmployee([BRANCH_ID]),
          orderIdParam: ORDER_ID,
        }),
      (e: unknown) => e instanceof OrderError && e.code === 'ORDER_NOT_READY_FOR_PICKUP',
    );
  });

  it('rejects wrong-branch staff', async () => {
    const prisma = buildPickupMock(readyOrder());
    await assert.rejects(
      () =>
        confirmAdminOrderPickup({
          organizationPrisma: prisma,
          staff: staffEmployee([OTHER_BRANCH]),
          orderIdParam: ORDER_ID,
        }),
      (e: unknown) => e instanceof OrderError && e.code === 'ORDER_FORBIDDEN',
    );
  });

  it('rejects invalid QR token on confirm', async () => {
    const prisma = buildPickupMock(readyOrder());
    await assert.rejects(
      () =>
        confirmAdminOrderPickup({
          organizationPrisma: prisma,
          staff: staffEmployee([BRANCH_ID]),
          orderIdParam: ORDER_ID,
          pickupQrTokenRaw: generatePickupQrToken(),
        }),
      (e: unknown) => e instanceof OrderError && e.code === 'ORDER_PICKUP_QR_INVALID',
    );
  });

  it('rejects duplicate pickup', async () => {
    const prisma = buildPickupMock(
      readyOrder({
        status: OrderStatus.COMPLETED,
        pickupQrConsumedAt: new Date(),
      }),
    );
    await assert.rejects(
      () =>
        confirmAdminOrderPickup({
          organizationPrisma: prisma,
          staff: staffEmployee([BRANCH_ID]),
          orderIdParam: ORDER_ID,
        }),
      (e: unknown) => e instanceof OrderError && e.code === 'ORDER_ALREADY_COMPLETED',
    );
  });
});
