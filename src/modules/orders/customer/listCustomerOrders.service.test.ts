import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';
import {
  BranchAcceptanceStatus,
  OrderStatus,
  OrganizationUserStatus,
} from '@prisma/client-organization';

import { listCustomerOrders } from './listOrders.service';

const CUSTOMER_A = '11111111-1111-4111-8111-111111111111';
const CUSTOMER_B = '22222222-2222-4222-8222-222222222222';

type StoredOrder = {
  id: string;
  customerUserId: string;
  status: OrderStatus;
  branchAcceptanceStatus: BranchAcceptanceStatus;
  createdAt: Date;
  items: [];
};

function buildOrdersMock(orders: StoredOrder[]) {
  const tx = {
    organizationUser: {
      findFirst: async () => ({
        id: CUSTOMER_A,
        status: OrganizationUserStatus.ACTIVE,
        deletedAt: null,
        passwordLockedUntil: null,
      }),
    },
    userRole: { findMany: async () => [{ role: { key: 'CUSTOMER' } }] },
  };

  const prisma = {
    $transaction: async (fn: (inner: typeof tx) => Promise<unknown>) => fn(tx),
    order: {
      count: async (args: { where: Record<string, unknown> }) => {
        return orders.filter((o) => matchesWhere(o, args.where)).length;
      },
      findMany: async (args: {
        where: Record<string, unknown>;
        skip?: number;
        take?: number;
        orderBy?: unknown;
      }) => {
        const matched = orders
          .filter((o) => matchesWhere(o, args.where))
          .sort((a, b) => {
            const t = b.createdAt.getTime() - a.createdAt.getTime();
            if (t !== 0) return t;
            return b.id.localeCompare(a.id);
          });
        const skip = args.skip ?? 0;
        const take = args.take ?? matched.length;
        return matched.slice(skip, skip + take).map(toRow);
      },
    },
  } as unknown as OrganizationPrismaClient;

  return prisma;
}

function toRow(o: StoredOrder) {
  return {
    ...o,
    orderNumber: `DC-${o.id.slice(0, 8)}`,
    branchId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    paymentStatus: 'PAID',
    branchResponseDeadlineAt: null,
    branchAcceptedAt: null,
    branchDeclinedAt: null,
    branchResponseMissedAt: null,
    cancelledAt: null,
    currencyCode: 'SAR',
    subtotalAmountMinor: 1000,
    totalAmountMinor: 1000,
    loyaltyPointsRedeemed: 0,
    loyaltyDiscountMinor: 0,
    cupRewardUsed: false,
    cupRewardValueMinor: 0,
    cupRewardDiscountMinor: 0,
    pickupAt: o.createdAt,
    branchTimezone: 'UTC',
    branchCode: 'B1',
    branchNameEn: 'Branch',
    branchNameAr: 'Branch',
    customerNote: null,
    paidAt: o.createdAt,
    createdAt: o.createdAt,
    updatedAt: o.createdAt,
    items: [],
  };
}

function matchesWhere(order: StoredOrder, where: Record<string, unknown>): boolean {
  if (where.customerUserId && where.customerUserId !== order.customerUserId) {
    return false;
  }
  const and = where.AND as Array<Record<string, unknown>> | undefined;
  if (and) {
    return and.every((clause) => matchesWhere(order, clause));
  }
  const or = where.OR as Array<Record<string, unknown>> | undefined;
  if (or) {
    return or.some((clause) => matchesWhere(order, clause));
  }
  const status = where.status as { in?: OrderStatus[]; notIn?: OrderStatus[] } | undefined;
  if (status?.in && !status.in.includes(order.status)) {
    return false;
  }
  if (status?.notIn && status.notIn.includes(order.status)) {
    return false;
  }
  const intake = where.branchAcceptanceStatus as
    | { in?: BranchAcceptanceStatus[]; notIn?: BranchAcceptanceStatus[] }
    | undefined;
  if (intake?.in && !intake.in.includes(order.branchAcceptanceStatus)) {
    return false;
  }
  if (intake?.notIn && intake.notIn.includes(order.branchAcceptanceStatus)) {
    return false;
  }
  return true;
}

function orderRow(
  id: string,
  status: OrderStatus,
  branchAcceptanceStatus: BranchAcceptanceStatus,
  createdAt: Date,
  customerUserId = CUSTOMER_A,
): StoredOrder {
  return {
    id,
    customerUserId,
    status,
    branchAcceptanceStatus,
    createdAt,
    items: [],
  };
}

describe('listCustomerOrders pagination and filters', () => {
  const baseTime = new Date('2026-10-14T12:00:00.000Z');

  const fixture: StoredOrder[] = [
    orderRow('00000001-0000-4000-8000-000000000001', OrderStatus.READY, BranchAcceptanceStatus.ACCEPTED, baseTime),
    orderRow('00000002-0000-4000-8000-000000000002', OrderStatus.COMPLETED, BranchAcceptanceStatus.ACCEPTED, new Date(baseTime.getTime() - 1000)),
    orderRow('00000003-0000-4000-8000-000000000003', OrderStatus.CANCELLED, BranchAcceptanceStatus.ACCEPTED, new Date(baseTime.getTime() - 2000)),
    orderRow('00000004-0000-4000-8000-000000000004', OrderStatus.PENDING, BranchAcceptanceStatus.DECLINED, new Date(baseTime.getTime() - 3000)),
    orderRow('00000005-0000-4000-8000-000000000005', OrderStatus.CONFIRMED, BranchAcceptanceStatus.TIMED_OUT, new Date(baseTime.getTime() - 4000)),
    orderRow('00000006-0000-4000-8000-000000000006', OrderStatus.PREPARING, BranchAcceptanceStatus.ACCEPTED, new Date(baseTime.getTime() - 5000)),
    orderRow('00000007-0000-4000-8000-000000000007', OrderStatus.PENDING, BranchAcceptanceStatus.AWAITING_RESPONSE, new Date(baseTime.getTime() - 6000), CUSTOMER_B),
  ];

  it('defaults page 1 limit 20 filter all for customer', async () => {
    const prisma = buildOrdersMock(fixture);
    const result = await listCustomerOrders({
      organizationPrisma: prisma,
      customerUserId: CUSTOMER_A,
    });
    assert.equal(result.orders.length, 6);
    assert.equal(result.pagination.page, 1);
    assert.equal(result.pagination.limit, 20);
    assert.equal(result.pagination.total, 6);
    assert.equal(result.pagination.hasNextPage, false);
  });

  it('paginates with custom limit and hasNextPage', async () => {
    const prisma = buildOrdersMock(fixture);
    const page1 = await listCustomerOrders({
      organizationPrisma: prisma,
      customerUserId: CUSTOMER_A,
      page: 1,
      limit: 2,
    });
    assert.equal(page1.orders.length, 2);
    assert.equal(page1.pagination.totalPages, 3);
    assert.equal(page1.pagination.hasNextPage, true);

    const page3 = await listCustomerOrders({
      organizationPrisma: prisma,
      customerUserId: CUSTOMER_A,
      page: 3,
      limit: 2,
    });
    assert.equal(page3.orders.length, 2);
    assert.equal(page3.pagination.hasNextPage, false);
  });

  it('active filter excludes terminal statuses and declined/timed out intake', async () => {
    const prisma = buildOrdersMock(fixture);
    const result = await listCustomerOrders({
      organizationPrisma: prisma,
      customerUserId: CUSTOMER_A,
      filter: 'active',
    });
    const ids = result.orders.map((o) => o.id);
    assert.deepEqual(ids, [
      '00000001-0000-4000-8000-000000000001',
      '00000006-0000-4000-8000-000000000006',
    ]);
  });

  it('past filter includes completed, cancelled, declined and timed out', async () => {
    const prisma = buildOrdersMock(fixture);
    const result = await listCustomerOrders({
      organizationPrisma: prisma,
      customerUserId: CUSTOMER_A,
      filter: 'past',
    });
    assert.equal(result.orders.length, 4);
    const statuses = new Set(result.orders.map((o) => o.status));
    assert.ok(statuses.has('COMPLETED'));
    assert.ok(statuses.has('CANCELLED'));
    assert.ok(statuses.has('PENDING'));
    assert.ok(statuses.has('CONFIRMED'));
  });

  it('invalid filter normalizes to all', async () => {
    const prisma = buildOrdersMock(fixture);
    const result = await listCustomerOrders({
      organizationPrisma: prisma,
      customerUserId: CUSTOMER_A,
      filter: 'bogus',
    });
    assert.equal(result.pagination.total, 6);
  });

  it('page beyond last returns empty orders with stable metadata', async () => {
    const prisma = buildOrdersMock(fixture);
    const result = await listCustomerOrders({
      organizationPrisma: prisma,
      customerUserId: CUSTOMER_A,
      page: 99,
      limit: 20,
    });
    assert.equal(result.orders.length, 0);
    assert.equal(result.pagination.total, 6);
    assert.equal(result.pagination.hasNextPage, false);
  });

  it('orders newest first with id tie-breaker', async () => {
    const prisma = buildOrdersMock(fixture);
    const result = await listCustomerOrders({
      organizationPrisma: prisma,
      customerUserId: CUSTOMER_A,
      filter: 'all',
    });
    assert.equal(result.orders[0]?.id, '00000001-0000-4000-8000-000000000001');
  });
});
