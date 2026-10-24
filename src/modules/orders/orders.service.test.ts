import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';
import { BranchStatus, OrderStatus, OrganizationUserStatus } from '@prisma/client-organization';

import { AuthError } from '../auth/errors';
import { getAdminOrder } from './admin/getOrder.service';
import { listAdminOrders } from './admin/listOrders.service';
import { createCustomerOrder } from './customer/createOrder.service';
import { getCustomerOrder } from './customer/getOrder.service';
import { listCustomerOrders } from './customer/listOrders.service';
import { buildCreateOrderFingerprint } from './idempotency';
import { OrderError } from './errors';
import { DevelopmentAutoPaidSettlement } from './payment/orderPaymentSettlement.port';
import {
  attachCupMockToTx,
  type CupMockState,
} from '../cupRewards/cupRewardTestMock';
import {
  attachLoyaltyMockToTx,
  type LoyaltyMockState,
} from '../loyalty/loyaltyTestMock';

const CUSTOMER_A = '11111111-1111-4111-8111-111111111111';
const CUSTOMER_B = '22222222-2222-4222-8222-222222222222';
const BRANCH_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const OTHER_BRANCH = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const PRODUCT_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const CATEGORY_ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const ORDER_ID = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';

function futurePickupIso(now: Date): string {
  const dt = new Date(now.getTime() + 2 * 60 * 60 * 1000);
  dt.setUTCSeconds(0, 0);
  const minute = dt.getUTCMinutes();
  dt.setUTCMinutes(Math.ceil(minute / 5) * 5, 0, 0);
  return dt.toISOString();
}

function adminStaff() {
  return {
    userId: 'admin',
    roles: ['ADMIN'],
    assignedBranchIds: [],
    isOrganizationAdmin: true,
  };
}

function managerStaff(branchIds: string[]) {
  return {
    userId: 'manager',
    roles: ['MANAGER'],
    assignedBranchIds: branchIds,
    isOrganizationAdmin: false,
  };
}

function employeeStaff(branchIds: string[]) {
  return {
    userId: 'employee',
    roles: ['EMPLOYEE'],
    assignedBranchIds: branchIds,
    isOrganizationAdmin: false,
  };
}

const BRANCH_PRODUCT_ROW_ID = '99999999-9999-4999-8999-999999999999';

type MockState = {
  orders: Array<Record<string, unknown>>;
  idempotency: Array<Record<string, unknown>>;
  sequence: number;
  stockQty?: number;
};

function buildMockPrisma(state: MockState, options?: { productAvailable?: boolean }) {
  if (state.stockQty === undefined) {
    state.stockQty = 100;
  }
  const productAvailable = options?.productAvailable ?? true;
  const branch = {
    id: BRANCH_ID,
    code: 'BR01',
    nameEn: 'Branch',
    nameAr: '???',
    timezone: 'UTC',
    status: BranchStatus.ACTIVE,
    isPickupEnabled: true,
    openingHours: [
      {
        dayOfWeek: 0,
        isClosed: false,
        openTime: new Date(Date.UTC(1970, 0, 1, 0, 0, 0)),
        closeTime: new Date(Date.UTC(1970, 0, 1, 23, 59, 0)),
      },
      {
        dayOfWeek: 1,
        isClosed: false,
        openTime: new Date(Date.UTC(1970, 0, 1, 0, 0, 0)),
        closeTime: new Date(Date.UTC(1970, 0, 1, 23, 59, 0)),
      },
      {
        dayOfWeek: 2,
        isClosed: false,
        openTime: new Date(Date.UTC(1970, 0, 1, 0, 0, 0)),
        closeTime: new Date(Date.UTC(1970, 0, 1, 23, 59, 0)),
      },
      {
        dayOfWeek: 3,
        isClosed: false,
        openTime: new Date(Date.UTC(1970, 0, 1, 0, 0, 0)),
        closeTime: new Date(Date.UTC(1970, 0, 1, 23, 59, 0)),
      },
      {
        dayOfWeek: 4,
        isClosed: false,
        openTime: new Date(Date.UTC(1970, 0, 1, 0, 0, 0)),
        closeTime: new Date(Date.UTC(1970, 0, 1, 23, 59, 0)),
      },
      {
        dayOfWeek: 5,
        isClosed: false,
        openTime: new Date(Date.UTC(1970, 0, 1, 0, 0, 0)),
        closeTime: new Date(Date.UTC(1970, 0, 1, 23, 59, 0)),
      },
      {
        dayOfWeek: 6,
        isClosed: false,
        openTime: new Date(Date.UTC(1970, 0, 1, 0, 0, 0)),
        closeTime: new Date(Date.UTC(1970, 0, 1, 23, 59, 0)),
      },
    ],
  };

  const product = {
    id: PRODUCT_ID,
    code: 'LATTE',
    nameEn: 'Latte',
    nameAr: '?????',
    price: { toFixed: () => '18.00' },
    isActive: true,
    isCupRewardEligible: false,
    category: { isActive: true },
  };

  const cupState: CupMockState = {
    settings: new Map(),
    accounts: [],
    transactions: [],
  };

  const loyaltyState: LoyaltyMockState = {
    settings: new Map(),
    wallets: [],
    transactions: [],
  };

  const tx = {
    organizationUser: {
      findFirst: async () => ({
        id: CUSTOMER_A,
        status: OrganizationUserStatus.ACTIVE,
        deletedAt: null,
        passwordLockedUntil: null,
      }),
    },
    userRole: {
      findMany: async () => [{ role: { key: 'CUSTOMER' } }],
    },
    orderCreateIdempotencyKey: {
      findUnique: async (args: { where: { customerUserId_idempotencyKey: { idempotencyKey: string } } }) => {
        const row = state.idempotency.find(
          (r) => r.idempotencyKey === args.where.customerUserId_idempotencyKey.idempotencyKey,
        );
        if (!row) return null;
        const order = state.orders.find((o) => o.id === row.orderId);
        return order ? { ...row, order } : null;
      },
    },
    branch: {
      findUnique: async () => branch,
    },
    product: {
      findMany: async () => [product],
    },
    branchProduct: {
      findMany: async () =>
        productAvailable ? [{ productId: PRODUCT_ID, isAvailable: true, id: BRANCH_PRODUCT_ROW_ID }] : [],
    },
    $queryRaw: async (query: TemplateStringsArray) => {
      const sql = query.join(' ');
      if (sql.includes('order_number_daily_sequences')) {
        state.sequence += 1;
        return [{ last_value: state.sequence }];
      }
      if (sql.includes('branch_product_stock')) {
        return [{ branch_product_id: BRANCH_PRODUCT_ROW_ID, quantity: state.stockQty ?? 0 }];
      }
      return [];
    },
    $executeRaw: async (query: TemplateStringsArray, ...values: unknown[]) => {
      const sql = query.join(' ');
      if (sql.includes('branch_product_stock') && sql.includes('quantity -')) {
        const requested = Number(values[0]);
        const current = state.stockQty ?? 0;
        if (current < requested) {
          return 0;
        }
        state.stockQty = current - requested;
        return 1;
      }
      return 1;
    },
    order: {
      create: async (args: { data: Record<string, unknown>; include: unknown }) => {
        const id = (args.data.id as string) ?? ORDER_ID;
        const order = {
          id,
          orderNumber: args.data.orderNumber,
          customerUserId: args.data.customerUserId,
          branchId: args.data.branchId,
          status: args.data.status,
          paymentStatus: args.data.paymentStatus,
          branchAcceptanceStatus: args.data.branchAcceptanceStatus,
          branchResponseDeadlineAt: args.data.branchResponseDeadlineAt,
          paidAt: args.data.paidAt,
          currencyCode: 'SAR',
          subtotalAmountMinor: args.data.subtotalAmountMinor,
          totalAmountMinor: args.data.totalAmountMinor,
          loyaltyPointsRedeemed: args.data.loyaltyPointsRedeemed ?? 0,
          loyaltyDiscountMinor: args.data.loyaltyDiscountMinor ?? 0,
          cupRewardUsed: args.data.cupRewardUsed ?? false,
          cupRewardDiscountMinor: args.data.cupRewardDiscountMinor ?? 0,
          cupRewardProductId: args.data.cupRewardProductId ?? null,
          cupRewardProductNameEn: args.data.cupRewardProductNameEn ?? null,
          cupRewardProductNameAr: args.data.cupRewardProductNameAr ?? null,
          cupRewardOrderItemId: args.data.cupRewardOrderItemId ?? null,
          pickupAt: args.data.pickupAt,
          branchTimezone: args.data.branchTimezone,
          branchCode: args.data.branchCode,
          branchNameEn: args.data.branchNameEn,
          branchNameAr: args.data.branchNameAr,
          customerNote: args.data.customerNote ?? null,
          createdAt: new Date(),
          updatedAt: new Date(),
          items: [
            {
              id: 'item-1',
              productId: PRODUCT_ID,
              productCode: 'LATTE',
              productNameEn: 'Latte',
              productNameAr: '?????',
              unitPriceAmountMinor: 1800,
              quantity: 1,
              lineTotalAmountMinor: 1800,
              sortOrder: 0,
              createdAt: new Date(),
            },
          ],
          statusEvents: [
            {
              id: 'evt-1',
              fromStatus: null,
              toStatus: OrderStatus.PENDING,
              actorUserId: CUSTOMER_A,
              actorRoleKey: 'CUSTOMER',
              note: 'Order created',
              createdAt: new Date(),
            },
          ],
        };
        state.orders.push(order);
        const idemPayload = args.data.idempotencyKey as {
          create: { idempotencyKey: string; requestFingerprint: string };
        };
        state.idempotency.push({
          customerUserId: CUSTOMER_A,
          idempotencyKey: idemPayload.create.idempotencyKey,
          requestFingerprint: idemPayload.create.requestFingerprint,
          orderId: id,
        });
        return order;
      },
      findFirst: async (args: { where: { id?: string; customerUserId?: string } }) => {
        return (
          state.orders.find(
            (o) =>
              (!args.where.id || o.id === args.where.id) &&
              (!args.where.customerUserId || o.customerUserId === args.where.customerUserId),
          ) ?? null
        );
      },
      findUnique: async (args: { where: { id: string } }) =>
        state.orders.find((o) => o.id === args.where.id) ?? null,
      count: async (args: { where: { customerUserId?: string; branchId?: { in: string[] } } }) => {
        return state.orders.filter((o) => {
          if (args.where.customerUserId && o.customerUserId !== args.where.customerUserId) return false;
          if (args.where.branchId?.in && !args.where.branchId.in.includes(o.branchId as string)) return false;
          return true;
        }).length;
      },
      findMany: async (args: {
        where: { customerUserId?: string; branchId?: { in: string[] } | string };
      }) => {
        return state.orders.filter((o) => {
          if (args.where.customerUserId && o.customerUserId !== args.where.customerUserId) return false;
          if (typeof args.where.branchId === 'string' && o.branchId !== args.where.branchId) return false;
          if (args.where.branchId && typeof args.where.branchId === 'object' && 'in' in args.where.branchId) {
            if (!args.where.branchId.in.includes(o.branchId as string)) return false;
          }
          return true;
        });
      },
    },
  };

  attachLoyaltyMockToTx(tx, loyaltyState);
  attachCupMockToTx(tx, cupState);

  const prisma = {
    $transaction: async (fn: (client: typeof tx) => Promise<unknown>) => fn(tx),
    order: tx.order,
    organizationUser: tx.organizationUser,
    userRole: tx.userRole,
  } as unknown as OrganizationPrismaClient;

  return { prisma, state };
}

describe('createCustomerOrder', () => {
  it('creates PAID order with snapshots and audit event', async () => {
    const now = new Date('2026-10-14T10:00:00.000Z');
    const { prisma } = buildMockPrisma({ orders: [], idempotency: [], sequence: 0, stockQty: 20 });

    const result = await createCustomerOrder({
      organizationPrisma: prisma,
      customerUserId: CUSTOMER_A,
      idempotencyKey: 'key-1',
      branchId: BRANCH_ID,
      pickupAt: futurePickupIso(now),
      items: [{ productId: PRODUCT_ID, quantity: 1 }],
      now,
      paymentSettlement: new DevelopmentAutoPaidSettlement(),
    });

    assert.equal(result.created, true);
    assert.equal(result.order.paymentStatus, 'PAID');
    assert.equal(result.order.total, '18.00');
    assert.equal(result.order.items[0]?.unitPrice, '18.00');
    assert.equal(result.order.status, 'PENDING');
    assert.equal(result.order.statusEvents[0]?.toStatus, 'PENDING');
    assert.ok(result.order.paidAt);
    assert.match(result.order.orderNumber, /^DC-\d{6}-\d{6}$/);
  });

  it('rejects unavailable product at branch', async () => {
    const now = new Date('2026-10-14T10:00:00.000Z');
    const { prisma } = buildMockPrisma(
      { orders: [], idempotency: [], sequence: 0 },
      { productAvailable: false },
    );

    await assert.rejects(
      () =>
        createCustomerOrder({
          organizationPrisma: prisma,
          customerUserId: CUSTOMER_A,
          idempotencyKey: 'key-2',
          branchId: BRANCH_ID,
          pickupAt: futurePickupIso(now),
          items: [{ productId: PRODUCT_ID, quantity: 1 }],
          now,
        }),
      (error: unknown) => error instanceof OrderError && error.code === 'ORDER_PRODUCT_UNAVAILABLE',
    );
  });

  it('returns same order for idempotent replay', async () => {
    const now = new Date('2026-10-14T10:00:00.000Z');
    const state: MockState = { orders: [], idempotency: [], sequence: 0 };
    const { prisma } = buildMockPrisma(state);
    const pickupAt = futurePickupIso(now);
    const body = {
      organizationPrisma: prisma,
      customerUserId: CUSTOMER_A,
      idempotencyKey: 'key-replay',
      branchId: BRANCH_ID,
      pickupAt,
      items: [{ productId: PRODUCT_ID, quantity: 1 }],
      now,
    };

    const first = await createCustomerOrder(body);
    const second = await createCustomerOrder(body);
    assert.equal(first.created, true);
    assert.equal(second.created, false);
    assert.equal(first.order.id, second.order.id);
    assert.equal(state.orders.length, 1);
  });

  it('deducts stock on successful create', async () => {
    const now = new Date('2026-10-14T10:00:00.000Z');
    const state: MockState = { orders: [], idempotency: [], sequence: 0, stockQty: 20 };
    const { prisma } = buildMockPrisma(state);

    await createCustomerOrder({
      organizationPrisma: prisma,
      customerUserId: CUSTOMER_A,
      idempotencyKey: 'stock-deduct',
      branchId: BRANCH_ID,
      pickupAt: futurePickupIso(now),
      items: [{ productId: PRODUCT_ID, quantity: 5 }],
      now,
    });

    assert.equal(state.stockQty, 15);
  });

  it('rejects insufficient stock without creating order', async () => {
    const now = new Date('2026-10-14T10:00:00.000Z');
    const state: MockState = { orders: [], idempotency: [], sequence: 0, stockQty: 4 };
    const { prisma } = buildMockPrisma(state);

    await assert.rejects(
      () =>
        createCustomerOrder({
          organizationPrisma: prisma,
          customerUserId: CUSTOMER_A,
          idempotencyKey: 'stock-fail',
          branchId: BRANCH_ID,
          pickupAt: futurePickupIso(now),
          items: [{ productId: PRODUCT_ID, quantity: 5 }],
          now,
        }),
      (error: unknown) => error instanceof OrderError && error.code === 'ORDER_INSUFFICIENT_STOCK',
    );
    assert.equal(state.orders.length, 0);
    assert.equal(state.stockQty, 4);
  });

  it('idempotent replay does not deduct stock twice', async () => {
    const now = new Date('2026-10-14T10:00:00.000Z');
    const state: MockState = { orders: [], idempotency: [], sequence: 0, stockQty: 20 };
    const { prisma } = buildMockPrisma(state);
    const body = {
      organizationPrisma: prisma,
      customerUserId: CUSTOMER_A,
      idempotencyKey: 'stock-idem',
      branchId: BRANCH_ID,
      pickupAt: futurePickupIso(now),
      items: [{ productId: PRODUCT_ID, quantity: 5 }],
      now,
    };

    await createCustomerOrder(body);
    await createCustomerOrder(body);
    assert.equal(state.stockQty, 15);
  });

  it('conflicts when idempotency key reused with different body', async () => {
    const now = new Date('2026-10-14T10:00:00.000Z');
    const { prisma } = buildMockPrisma({ orders: [], idempotency: [], sequence: 0, stockQty: 20 });
    const base = {
      organizationPrisma: prisma,
      customerUserId: CUSTOMER_A,
      idempotencyKey: 'key-conflict',
      branchId: BRANCH_ID,
      pickupAt: futurePickupIso(now),
      now,
    };

    await createCustomerOrder({ ...base, items: [{ productId: PRODUCT_ID, quantity: 1 }] });

    await assert.rejects(
      () => createCustomerOrder({ ...base, items: [{ productId: PRODUCT_ID, quantity: 2 }] }),
      (error: unknown) =>
        error instanceof OrderError && error.code === 'ORDER_IDEMPOTENCY_KEY_REUSE_CONFLICT',
    );
  });
});

describe('customer order access', () => {
  it('denies other customer order detail', async () => {
    const order = {
      id: ORDER_ID,
      customerUserId: CUSTOMER_B,
      branchId: BRANCH_ID,
      orderNumber: 'DC-261014-000001',
      status: OrderStatus.PENDING,
      paymentStatus: 'PAID',
      branchAcceptanceStatus: 'AWAITING_RESPONSE',
      branchResponseDeadlineAt: new Date(),
      currencyCode: 'SAR',
      subtotalAmountMinor: 1800,
      totalAmountMinor: 1800,
      pickupAt: new Date(),
      branchTimezone: 'UTC',
      branchCode: 'BR01',
      branchNameEn: 'Branch',
      branchNameAr: '???',
      customerNote: null,
      paidAt: new Date(),
      createdAt: new Date(),
      updatedAt: new Date(),
      items: [],
      statusEvents: [],
    };

    const detailOrder = {
      ...order,
      branchAcceptedAt: null,
      branchDeclinedAt: null,
      branchResponseMissedAt: null,
      cancelledAt: null,
      cancellationReason: null,
      stockRestoredAt: null,
      cancellationRequest: null,
      branchResponseDeadlineAt: new Date(Date.now() + 600_000),
    };
    const txLoad = {
      $queryRaw: async () => [{ id: detailOrder.id }],
      order: {
        findUnique: async () => detailOrder,
        updateMany: async () => ({ count: 0 }),
      },
      orderStatusEvent: { create: async () => ({}) },
    };
    let transactionCalls = 0;
    const prisma = {
      $transaction: async (fn: (tx: unknown) => Promise<unknown>) => {
        transactionCalls += 1;
        if (transactionCalls === 1) {
          return fn({
            organizationUser: {
              findFirst: async () => ({
                id: CUSTOMER_A,
                status: OrganizationUserStatus.ACTIVE,
                deletedAt: null,
                passwordLockedUntil: null,
              }),
            },
            userRole: { findMany: async () => [{ role: { key: 'CUSTOMER' } }] },
          });
        }
        return fn(txLoad);
      },
    } as unknown as OrganizationPrismaClient;

    await assert.rejects(
      () =>
        getCustomerOrder({
          organizationPrisma: prisma,
          customerUserId: CUSTOMER_A,
          orderIdParam: order.id,
        }),
      (error: unknown) => error instanceof OrderError && error.code === 'ORDER_NOT_FOUND',
    );
  });
});

describe('admin order access', () => {
  const storedOrder = {
    id: ORDER_ID,
    customerUserId: CUSTOMER_A,
    branchId: BRANCH_ID,
    orderNumber: 'DC-261014-000001',
    status: OrderStatus.PENDING,
    paymentStatus: 'PAID',
    branchAcceptanceStatus: 'AWAITING_RESPONSE',
    branchResponseDeadlineAt: new Date(Date.now() + 600_000),
    branchAcceptedAt: null,
    branchDeclinedAt: null,
    branchResponseMissedAt: null,
    cancelledAt: null,
    cancellationReason: null,
    stockRestoredAt: null,
    currencyCode: 'SAR',
    subtotalAmountMinor: 1800,
    totalAmountMinor: 1800,
    pickupAt: new Date(),
    branchTimezone: 'UTC',
    branchCode: 'BR01',
    branchNameEn: 'Branch',
    branchNameAr: '???',
    customerNote: null,
    paidAt: new Date(),
    createdAt: new Date(),
    updatedAt: new Date(),
    items: [],
    statusEvents: [],
    cancellationRequest: null,
  };

  function prismaForOrderDetail(order: typeof storedOrder) {
    const tx = {
      $queryRaw: async () => [{ id: order.id }],
      order: {
        findUnique: async () => order,
        updateMany: async () => ({ count: 0 }),
      },
      orderStatusEvent: { create: async () => ({}) },
    };
    return {
      $transaction: async (fn: (inner: typeof tx) => Promise<unknown>) => fn(tx),
    } as unknown as OrganizationPrismaClient;
  }

  it('ADMIN can load order', async () => {
    const prisma = prismaForOrderDetail(storedOrder);

    const order = await getAdminOrder({
      organizationPrisma: prisma,
      staff: adminStaff(),
      orderIdParam: ORDER_ID,
    });
    assert.equal(order.id, ORDER_ID);
  });

  it('MANAGER denied for unassigned branch order', async () => {
    const prisma = prismaForOrderDetail({ ...storedOrder, branchId: OTHER_BRANCH });

    await assert.rejects(
      () =>
        getAdminOrder({
          organizationPrisma: prisma,
          staff: managerStaff([BRANCH_ID]),
          orderIdParam: ORDER_ID,
        }),
      (error: unknown) => error instanceof OrderError && error.code === 'ORDER_FORBIDDEN',
    );
  });

  it('EMPLOYEE can load assigned branch order', async () => {
    const prisma = prismaForOrderDetail(storedOrder);

    const order = await getAdminOrder({
      organizationPrisma: prisma,
      staff: employeeStaff([BRANCH_ID]),
      orderIdParam: ORDER_ID,
    });
    assert.equal(order.branchId, BRANCH_ID);
  });

  it('list scopes MANAGER to assigned branches', async () => {
    const prisma = {
      order: {
        count: async () => 0,
        findMany: async () => [],
      },
    } as unknown as OrganizationPrismaClient;

    await assert.rejects(
      () =>
        listAdminOrders({
          organizationPrisma: prisma,
          staff: managerStaff([BRANCH_ID]),
          branchId: OTHER_BRANCH,
        }),
      (error: unknown) => error instanceof OrderError && error.code === 'ORDER_FORBIDDEN',
    );
  });
});

describe('idempotency fingerprint', () => {
  it('is stable for same payload', () => {
    const a = buildCreateOrderFingerprint({
      branchId: BRANCH_ID,
      pickupAt: '2026-10-14T12:00:00.000Z',
      items: [{ productId: PRODUCT_ID, quantity: 1 }],
    });
    const b = buildCreateOrderFingerprint({
      branchId: BRANCH_ID,
      pickupAt: '2026-10-14T12:00:00.000Z',
      items: [{ productId: PRODUCT_ID, quantity: 1 }],
    });
    assert.equal(a, b);
  });
});
