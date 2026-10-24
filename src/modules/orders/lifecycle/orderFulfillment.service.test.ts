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
import { updateAdminOrderFulfillmentStatus } from './updateFulfillmentStatus.service';

const ORDER_ID = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const BRANCH_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const OTHER_BRANCH = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

type MockOrder = Record<string, unknown>;

function staffAdmin() {
  return { userId: 'admin', roles: ['ADMIN'], assignedBranchIds: [], isOrganizationAdmin: true };
}
function staffManager(branches: string[]) {
  return { userId: 'mgr', roles: ['MANAGER'], assignedBranchIds: branches, isOrganizationAdmin: false };
}
function staffEmployee(branches: string[]) {
  return { userId: 'emp', roles: ['EMPLOYEE'], assignedBranchIds: branches, isOrganizationAdmin: false };
}

function buildFulfillmentMock(initial: MockOrder, loyaltyInitial?: Partial<LoyaltyMockState>) {
  let order: MockOrder = { ...initial };
  const statusEvents: Array<Record<string, unknown>> = [];
  const loyaltyState: LoyaltyMockState = {
    settings: loyaltyInitial?.settings ?? defaultLoyaltyEnabledSettings(),
    wallets: loyaltyInitial?.wallets ?? [],
    transactions: loyaltyInitial?.transactions ?? [],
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
          loyaltyProcessedAt?: null;
          cupProcessedAt?: null;
        };
        if (where.id !== order.id) {
          return { count: 0 };
        }
        if (
          where.status !== undefined &&
          where.status !== order.status
        ) {
          return { count: 0 };
        }
        if (
          where.branchAcceptanceStatus !== undefined &&
          where.branchAcceptanceStatus !== order.branchAcceptanceStatus
        ) {
          return { count: 0 };
        }
        if (
          where.loyaltyProcessedAt === null &&
          order.loyaltyProcessedAt != null &&
          order.loyaltyProcessedAt !== undefined
        ) {
          return { count: 0 };
        }
        if (
          where.cupProcessedAt === null &&
          order.cupProcessedAt != null &&
          order.cupProcessedAt !== undefined
        ) {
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
  };

  attachLoyaltyMockToTx(tx, loyaltyState);
  attachCupMockToTx(tx, cupState);

  const prisma = {
    $transaction: async (fn: (inner: typeof tx) => Promise<unknown>) => fn(tx),
    getOrder: () => order,
    getStatusEvents: () => statusEvents,
    getLoyaltyState: () => loyaltyState,
  };

  return prisma as unknown as OrganizationPrismaClient & {
    getOrder: () => MockOrder;
    getStatusEvents: () => Array<Record<string, unknown>>;
    getLoyaltyState: () => LoyaltyMockState;
  };
}

function acceptedOrder(status: OrderStatus, overrides: Partial<MockOrder> = {}): MockOrder {
  const now = new Date();
  return {
    id: ORDER_ID,
    orderNumber: 'DC-261014-000001',
    customerUserId: '11111111-1111-4111-8111-111111111111',
    branchId: BRANCH_ID,
    status,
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
        isCupRewardEligibleSnapshot: false,
        sortOrder: 0,
        createdAt: now,
      },
    ],
    ...overrides,
  };
}

describe('Order fulfillment (F1)', () => {
  it('CONFIRMED ? PREPARING succeeds', async () => {
    const prisma = buildFulfillmentMock(acceptedOrder(OrderStatus.CONFIRMED));
    const result = await updateAdminOrderFulfillmentStatus({
      organizationPrisma: prisma,
      staff: staffAdmin(),
      orderIdParam: ORDER_ID,
      targetStatusRaw: 'PREPARING',
    });
    assert.equal(result.changed, true);
    assert.equal(result.order.status, 'PREPARING');
    assert.equal(prisma.getOrder().status, OrderStatus.PREPARING);
    assert.equal(prisma.getOrder().stockRestoredAt, null);
  });

  it('PREPARING ? READY succeeds', async () => {
    const prisma = buildFulfillmentMock(acceptedOrder(OrderStatus.PREPARING));
    const result = await updateAdminOrderFulfillmentStatus({
      organizationPrisma: prisma,
      staff: staffEmployee([BRANCH_ID]),
      orderIdParam: ORDER_ID,
      targetStatusRaw: 'READY',
    });
    assert.equal(result.order.status, 'READY');
  });

  it('READY ? COMPLETED succeeds', async () => {
    const prisma = buildFulfillmentMock(
      acceptedOrder(OrderStatus.READY, { totalAmountMinor: 2700 }),
    );
    const result = await updateAdminOrderFulfillmentStatus({
      organizationPrisma: prisma,
      staff: staffManager([BRANCH_ID]),
      orderIdParam: ORDER_ID,
      targetStatusRaw: 'COMPLETED',
    });
    assert.equal(result.order.status, 'COMPLETED');
    assert.equal(result.order.loyaltyPointsEarned, 5);
    assert.ok(prisma.getOrder().loyaltyProcessedAt);
    assert.equal(prisma.getLoyaltyState().transactions.length, 1);
    assert.equal(prisma.getLoyaltyState().wallets[0]?.pointsBalance, 5);
  });

  it('CONFIRMED ? READY rejected', async () => {
    const prisma = buildFulfillmentMock(acceptedOrder(OrderStatus.CONFIRMED));
    await assert.rejects(
      () =>
        updateAdminOrderFulfillmentStatus({
          organizationPrisma: prisma,
          staff: staffAdmin(),
          orderIdParam: ORDER_ID,
          targetStatusRaw: 'READY',
        }),
      (e: unknown) =>
        e instanceof OrderError && e.code === 'ORDER_INVALID_FULFILLMENT_TRANSITION',
    );
  });

  it('CONFIRMED ? COMPLETED rejected', async () => {
    const prisma = buildFulfillmentMock(acceptedOrder(OrderStatus.CONFIRMED));
    await assert.rejects(
      () =>
        updateAdminOrderFulfillmentStatus({
          organizationPrisma: prisma,
          staff: staffAdmin(),
          orderIdParam: ORDER_ID,
          targetStatusRaw: 'COMPLETED',
        }),
      (e: unknown) =>
        e instanceof OrderError && e.code === 'ORDER_INVALID_FULFILLMENT_TRANSITION',
    );
  });

  it('PREPARING ? COMPLETED rejected', async () => {
    const prisma = buildFulfillmentMock(acceptedOrder(OrderStatus.PREPARING));
    await assert.rejects(
      () =>
        updateAdminOrderFulfillmentStatus({
          organizationPrisma: prisma,
          staff: staffAdmin(),
          orderIdParam: ORDER_ID,
          targetStatusRaw: 'COMPLETED',
        }),
      (e: unknown) =>
        e instanceof OrderError && e.code === 'ORDER_INVALID_FULFILLMENT_TRANSITION',
    );
  });

  it('COMPLETED cannot transition', async () => {
    const prisma = buildFulfillmentMock(acceptedOrder(OrderStatus.COMPLETED));
    await assert.rejects(
      () =>
        updateAdminOrderFulfillmentStatus({
          organizationPrisma: prisma,
          staff: staffAdmin(),
          orderIdParam: ORDER_ID,
          targetStatusRaw: 'COMPLETED',
        }),
      (e: unknown) => e instanceof OrderError && e.code === 'ORDER_ALREADY_COMPLETED',
    );
  });

  it('CANCELLED cannot transition', async () => {
    const prisma = buildFulfillmentMock(
      acceptedOrder(OrderStatus.CANCELLED, {
        branchAcceptanceStatus: BranchAcceptanceStatus.DECLINED,
      }),
    );
    await assert.rejects(
      () =>
        updateAdminOrderFulfillmentStatus({
          organizationPrisma: prisma,
          staff: staffAdmin(),
          orderIdParam: ORDER_ID,
          targetStatusRaw: 'PREPARING',
        }),
      (e: unknown) => e instanceof OrderError && e.code === 'ORDER_ALREADY_FINALIZED',
    );
  });

  it('non-ACCEPTED order cannot transition', async () => {
    const prisma = buildFulfillmentMock(
      acceptedOrder(OrderStatus.CONFIRMED, {
        branchAcceptanceStatus: BranchAcceptanceStatus.AWAITING_RESPONSE,
      }),
    );
    await assert.rejects(
      () =>
        updateAdminOrderFulfillmentStatus({
          organizationPrisma: prisma,
          staff: staffAdmin(),
          orderIdParam: ORDER_ID,
          targetStatusRaw: 'PREPARING',
        }),
      (e: unknown) =>
        e instanceof OrderError && e.code === 'ORDER_INVALID_FULFILLMENT_TRANSITION',
    );
  });

  it('ADMIN allowed on any branch', async () => {
    const prisma = buildFulfillmentMock(
      acceptedOrder(OrderStatus.CONFIRMED, { branchId: OTHER_BRANCH }),
    );
    const result = await updateAdminOrderFulfillmentStatus({
      organizationPrisma: prisma,
      staff: staffAdmin(),
      orderIdParam: ORDER_ID,
      targetStatusRaw: 'PREPARING',
    });
    assert.equal(result.order.status, 'PREPARING');
  });

  it('assigned MANAGER allowed', async () => {
    const prisma = buildFulfillmentMock(acceptedOrder(OrderStatus.CONFIRMED));
    await updateAdminOrderFulfillmentStatus({
      organizationPrisma: prisma,
      staff: staffManager([BRANCH_ID]),
      orderIdParam: ORDER_ID,
      targetStatusRaw: 'PREPARING',
    });
  });

  it('assigned EMPLOYEE allowed', async () => {
    const prisma = buildFulfillmentMock(acceptedOrder(OrderStatus.CONFIRMED));
    await updateAdminOrderFulfillmentStatus({
      organizationPrisma: prisma,
      staff: staffEmployee([BRANCH_ID]),
      orderIdParam: ORDER_ID,
      targetStatusRaw: 'PREPARING',
    });
  });

  it('unassigned MANAGER denied', async () => {
    const prisma = buildFulfillmentMock(acceptedOrder(OrderStatus.CONFIRMED));
    await assert.rejects(
      () =>
        updateAdminOrderFulfillmentStatus({
          organizationPrisma: prisma,
          staff: staffManager([OTHER_BRANCH]),
          orderIdParam: ORDER_ID,
          targetStatusRaw: 'PREPARING',
        }),
      (e: unknown) => e instanceof OrderError && e.code === 'ORDER_FORBIDDEN',
    );
  });

  it('unassigned EMPLOYEE denied', async () => {
    const prisma = buildFulfillmentMock(acceptedOrder(OrderStatus.CONFIRMED));
    await assert.rejects(
      () =>
        updateAdminOrderFulfillmentStatus({
          organizationPrisma: prisma,
          staff: staffEmployee([OTHER_BRANCH]),
          orderIdParam: ORDER_ID,
          targetStatusRaw: 'PREPARING',
        }),
      (e: unknown) => e instanceof OrderError && e.code === 'ORDER_FORBIDDEN',
    );
  });

  it('creates status event on success', async () => {
    const prisma = buildFulfillmentMock(acceptedOrder(OrderStatus.CONFIRMED));
    await updateAdminOrderFulfillmentStatus({
      organizationPrisma: prisma,
      staff: staffAdmin(),
      orderIdParam: ORDER_ID,
      targetStatusRaw: 'PREPARING',
    });
    const events = prisma.getStatusEvents();
    assert.equal(events.length, 1);
    assert.equal(events[0].fromStatus, OrderStatus.CONFIRMED);
    assert.equal(events[0].toStatus, OrderStatus.PREPARING);
    assert.equal(events[0].actorUserId, 'admin');
  });

  it('concurrent transition fails when conditional update matches zero rows', async () => {
    const order = acceptedOrder(OrderStatus.CONFIRMED);
    const tx = {
      $queryRaw: async () => [{ id: ORDER_ID }],
      order: {
        findUnique: async () => ({
          ...order,
          items: [],
          statusEvents: [],
          cancellationRequest: null,
        }),
        updateMany: async () => ({ count: 0 }),
      },
      orderStatusEvent: { create: async () => ({}) },
    };
    const racePrisma = {
      $transaction: async (fn: (inner: typeof tx) => Promise<unknown>) => fn(tx),
    } as unknown as OrganizationPrismaClient;

    await assert.rejects(
      () =>
        updateAdminOrderFulfillmentStatus({
          organizationPrisma: racePrisma,
          staff: staffAdmin(),
          orderIdParam: ORDER_ID,
          targetStatusRaw: 'PREPARING',
        }),
      (e: unknown) =>
        e instanceof OrderError && e.code === 'ORDER_INVALID_FULFILLMENT_TRANSITION',
    );
  });

  it('idempotent when already at target status', async () => {
    const prisma = buildFulfillmentMock(acceptedOrder(OrderStatus.READY));
    const result = await updateAdminOrderFulfillmentStatus({
      organizationPrisma: prisma,
      staff: staffAdmin(),
      orderIdParam: ORDER_ID,
      targetStatusRaw: 'READY',
    });
    assert.equal(result.changed, false);
    assert.equal(prisma.getStatusEvents().length, 0);
  });
});
