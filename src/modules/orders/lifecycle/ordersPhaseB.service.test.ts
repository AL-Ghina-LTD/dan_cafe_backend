import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';
import {
  BranchAcceptanceStatus,
  CancellationRequestStatus,
  OrderStatus,
  OrganizationUserStatus,
  PaymentStatus,
} from '@prisma/client-organization';

import { acceptAdminOrder } from './branchAcceptOrder.service';
import { declineAdminOrder } from './branchDeclineOrder.service';
import { attachNotificationOutboxMockToTx } from '../../notifications/notificationTestMock';
import { cancelCustomerOrderDirect } from './customerDirectCancelOrder.service';
import { createCustomerOrderCancellationRequest } from './createCancellationRequest.service';
import { approveAdminOrderCancellationRequest } from './approveCancellationRequest.service';
import { rejectAdminOrderCancellationRequest } from './rejectCancellationRequest.service';
import { ensureBranchAcceptanceDeadline } from './ensureBranchAcceptanceDeadline';
import { OrderError } from '../errors';
import { ORDER_DIRECT_CANCEL_WINDOW_MS } from './constants';

const CUSTOMER_A = '11111111-1111-4111-8111-111111111111';
const BRANCH_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const OTHER_BRANCH = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const ORDER_ID = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const PRODUCT_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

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

function buildLifecycleMock(initial: MockOrder, options?: { stockRestoreCount?: { n: number } }) {
  const stockRestoreCount = options?.stockRestoreCount ?? { n: 0 };
  let order: MockOrder = { ...initial };
  let cancellationRequest: Record<string, unknown> | null =
    (initial.cancellationRequest as Record<string, unknown> | null) ?? null;

  const tx = {
    $queryRaw: async () => [{ id: order.id }],
    order: {
      findUnique: async () => ({
        ...order,
        items: order.items,
        statusEvents: order.statusEvents ?? [],
        cancellationRequest,
      }),
      updateMany: async (args: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
        const where = args.where as {
          id?: string;
          branchAcceptanceStatus?: string;
          branchResponseDeadlineAt?: { lte: Date };
          status?: { not: string };
          stockRestoredAt?: null;
        };
        if (where.stockRestoredAt === null && order.stockRestoredAt) {
          return { count: 0 };
        }
        if (where.branchAcceptanceStatus === BranchAcceptanceStatus.AWAITING_RESPONSE) {
          const deadline = order.branchResponseDeadlineAt as Date | null;
          if (
            where.branchResponseDeadlineAt &&
            deadline &&
            deadline <= where.branchResponseDeadlineAt.lte &&
            order.branchAcceptanceStatus === BranchAcceptanceStatus.AWAITING_RESPONSE
          ) {
            order = {
              ...order,
              branchAcceptanceStatus: BranchAcceptanceStatus.TIMED_OUT,
              status: OrderStatus.CANCELLED,
              branchResponseMissedAt: where.branchResponseDeadlineAt.lte,
              cancelledAt: where.branchResponseDeadlineAt.lte,
            };
            return { count: 1 };
          }
          if (args.data.branchAcceptanceStatus === BranchAcceptanceStatus.ACCEPTED) {
            order = { ...order, ...args.data };
            return { count: 1 };
          }
          if (args.data.branchAcceptanceStatus === BranchAcceptanceStatus.DECLINED) {
            order = { ...order, ...args.data };
            return { count: 1 };
          }
        }
        if (where.status?.not === OrderStatus.CANCELLED && order.status !== OrderStatus.CANCELLED) {
          order = { ...order, ...args.data };
          return { count: 1 };
        }
        if (where.stockRestoredAt === null) {
          order = { ...order, stockRestoredAt: args.data.stockRestoredAt };
          stockRestoreCount.n += 1;
          return { count: 1 };
        }
        return { count: 0 };
      },
    },
    orderStatusEvent: { create: async () => ({}) },
    orderCancellationRequest: {
      create: async (args: { data: Record<string, unknown> }) => {
        cancellationRequest = { id: 'req-1', ...args.data };
        return cancellationRequest;
      },
      updateMany: async (args: { where: { status: string }; data: Record<string, unknown> }) => {
        if (!cancellationRequest || cancellationRequest.status !== args.where.status) {
          return { count: 0 };
        }
        cancellationRequest = { ...cancellationRequest, ...args.data };
        return { count: 1 };
      },
    },
    organizationUser: {
      findFirst: async () => ({
        id: CUSTOMER_A,
        status: OrganizationUserStatus.ACTIVE,
        deletedAt: null,
        passwordLockedUntil: null,
      }),
    },
    userRole: { findMany: async () => [{ role: { key: 'CUSTOMER' } }] },
    $executeRaw: async () => 1,
  };

  attachNotificationOutboxMockToTx(tx as Record<string, unknown>);

  const prisma = {
    $transaction: async (fn: (inner: typeof tx) => Promise<unknown>) => fn(tx),
    getOrder: () => order,
    getCancellationRequest: () => cancellationRequest,
    getStockRestoreCount: () => stockRestoreCount.n,
  };

  return prisma as unknown as OrganizationPrismaClient & {
    getOrder: () => MockOrder;
    getStockRestoreCount: () => number;
  };
}

function basePaidOrder(now: Date, overrides: Partial<MockOrder> = {}): MockOrder {
  return {
    id: ORDER_ID,
    customerUserId: CUSTOMER_A,
    branchId: BRANCH_ID,
    orderNumber: 'DC-1',
    status: OrderStatus.PENDING,
    paymentStatus: PaymentStatus.PAID,
    branchAcceptanceStatus: BranchAcceptanceStatus.AWAITING_RESPONSE,
    branchResponseDeadlineAt: new Date(now.getTime() + 600_000),
    branchAcceptedAt: null,
    branchDeclinedAt: null,
    branchResponseMissedAt: null,
    cancelledAt: null,
    cancellationReason: null,
    stockRestoredAt: null,
    currencyCode: 'SAR',
    subtotalAmountMinor: 100,
    totalAmountMinor: 100,
    pickupAt: now,
    branchTimezone: 'UTC',
    branchCode: 'B1',
    branchNameEn: 'B',
    branchNameAr: 'B',
    customerNote: null,
    paidAt: now,
    createdAt: now,
    updatedAt: now,
    items: [
      {
        id: 'item-1',
        orderId: ORDER_ID,
        productId: PRODUCT_ID,
        quantity: 2,
        productCode: 'P',
        productNameEn: 'P',
        productNameAr: 'P',
        unitPriceAmountMinor: 50,
        lineTotalAmountMinor: 100,
        sortOrder: 0,
        createdAt: now,
      },
    ],
    statusEvents: [],
    cancellationRequest: null,
    ...overrides,
  };
}

describe('Orders Phase B lifecycle', () => {
  it('ADMIN accepts awaiting order to CONFIRMED without restoring stock', async () => {
    const now = new Date();
    const prisma = buildLifecycleMock(basePaidOrder(now));
    const result = await acceptAdminOrder({
      organizationPrisma: prisma,
      staff: staffAdmin(),
      orderIdParam: ORDER_ID,
      now,
    });
    assert.equal(result.order.status, OrderStatus.CONFIRMED);
    assert.equal(result.order.branchAcceptanceStatus, BranchAcceptanceStatus.ACCEPTED);
    assert.equal(prisma.getStockRestoreCount(), 0);
  });

  it('EMPLOYEE accepts assigned branch order', async () => {
    const now = new Date();
    const prisma = buildLifecycleMock(basePaidOrder(now));
    await acceptAdminOrder({
      organizationPrisma: prisma,
      staff: staffEmployee([BRANCH_ID]),
      orderIdParam: ORDER_ID,
      now,
    });
    assert.equal(prisma.getOrder().status, OrderStatus.CONFIRMED);
  });

  it('MANAGER denied for unassigned branch accept', async () => {
    const now = new Date();
    const prisma = buildLifecycleMock(basePaidOrder(now, { branchId: OTHER_BRANCH }));
    await assert.rejects(
      () =>
        acceptAdminOrder({
          organizationPrisma: prisma,
          staff: staffManager([BRANCH_ID]),
          orderIdParam: ORDER_ID,
          now,
        }),
      (e: unknown) => e instanceof OrderError && e.code === 'ORDER_FORBIDDEN',
    );
  });

  it('decline cancels without inventory restoration', async () => {
    const now = new Date();
    const prisma = buildLifecycleMock(basePaidOrder(now));
    await declineAdminOrder({
      organizationPrisma: prisma,
      staff: staffAdmin(),
      orderIdParam: ORDER_ID,
      now,
    });
    assert.equal(prisma.getOrder().status, OrderStatus.CANCELLED);
    assert.equal(prisma.getStockRestoreCount(), 0);
    await declineAdminOrder({
      organizationPrisma: prisma,
      staff: staffAdmin(),
      orderIdParam: ORDER_ID,
      now,
    });
    assert.equal(prisma.getStockRestoreCount(), 0);
  });

  it('lazy timeout cancels without inventory restoration', async () => {
    const now = new Date();
    const pastDeadline = new Date(now.getTime() - 1000);
    const prisma = buildLifecycleMock(
      basePaidOrder(now, { branchResponseDeadlineAt: pastDeadline }),
    );
    await prisma.$transaction(async (innerTx) => {
      const order = await innerTx.order.findUnique({ where: { id: ORDER_ID } });
      await ensureBranchAcceptanceDeadline(innerTx, order as never, now);
    });
    assert.equal(prisma.getOrder().branchAcceptanceStatus, BranchAcceptanceStatus.TIMED_OUT);
    assert.equal(prisma.getStockRestoreCount(), 0);
  });

  it('cannot accept after timeout finalized', async () => {
    const now = new Date();
    const prisma = buildLifecycleMock(
      basePaidOrder(now, {
        branchAcceptanceStatus: BranchAcceptanceStatus.TIMED_OUT,
        status: OrderStatus.CANCELLED,
      }),
    );
    await assert.rejects(
      () =>
        acceptAdminOrder({
          organizationPrisma: prisma,
          staff: staffAdmin(),
          orderIdParam: ORDER_ID,
          now,
        }),
      (e: unknown) =>
        e instanceof OrderError &&
        (e.code === 'ORDER_CANNOT_ACCEPT' || e.code === 'ORDER_ALREADY_FINALIZED'),
    );
  });

  it('customer direct cancel within 3 minutes does not restore inventory', async () => {
    const now = new Date();
    const prisma = buildLifecycleMock(basePaidOrder(now));
    await cancelCustomerOrderDirect({
      organizationPrisma: prisma,
      customerUserId: CUSTOMER_A,
      orderIdParam: ORDER_ID,
      now,
    });
    assert.equal(prisma.getOrder().status, OrderStatus.CANCELLED);
    assert.equal(prisma.getStockRestoreCount(), 0);
    await cancelCustomerOrderDirect({
      organizationPrisma: prisma,
      customerUserId: CUSTOMER_A,
      orderIdParam: ORDER_ID,
      now,
    });
    assert.equal(prisma.getStockRestoreCount(), 0);
  });

  it('direct cancel rejected after 3 minutes', async () => {
    const created = new Date(Date.now() - ORDER_DIRECT_CANCEL_WINDOW_MS - 1000);
    const now = new Date();
    const prisma = buildLifecycleMock(basePaidOrder(now, { createdAt: created }));
    await assert.rejects(
      () =>
        cancelCustomerOrderDirect({
          organizationPrisma: prisma,
          customerUserId: CUSTOMER_A,
          orderIdParam: ORDER_ID,
          now,
        }),
      (e: unknown) => e instanceof OrderError && e.code === 'ORDER_DIRECT_CANCELLATION_WINDOW_EXPIRED',
    );
  });

  it('customer can create cancellation request after window', async () => {
    const created = new Date(Date.now() - ORDER_DIRECT_CANCEL_WINDOW_MS - 1000);
    const now = new Date();
    const prisma = buildLifecycleMock(basePaidOrder(now, { createdAt: created }));
    const result = await createCustomerOrderCancellationRequest({
      organizationPrisma: prisma,
      customerUserId: CUSTOMER_A,
      orderIdParam: ORDER_ID,
      now,
    });
    assert.equal(result.order.cancellationRequest?.status, CancellationRequestStatus.PENDING);
    assert.equal(result.order.status, OrderStatus.PENDING);
  });

  it('duplicate cancellation request rejected', async () => {
    const created = new Date(Date.now() - ORDER_DIRECT_CANCEL_WINDOW_MS - 1000);
    const now = new Date();
    const prisma = buildLifecycleMock(basePaidOrder(now, { createdAt: created }));
    await createCustomerOrderCancellationRequest({
      organizationPrisma: prisma,
      customerUserId: CUSTOMER_A,
      orderIdParam: ORDER_ID,
      now,
    });
    await assert.rejects(
      () =>
        createCustomerOrderCancellationRequest({
          organizationPrisma: prisma,
          customerUserId: CUSTOMER_A,
          orderIdParam: ORDER_ID,
          now,
        }),
      (e: unknown) => e instanceof OrderError && e.code === 'CANCELLATION_REQUEST_ALREADY_EXISTS',
    );
  });

  it('MANAGER approves cancellation without inventory restoration', async () => {
    const created = new Date(Date.now() - ORDER_DIRECT_CANCEL_WINDOW_MS - 1000);
    const now = new Date();
    const prisma = buildLifecycleMock(basePaidOrder(now, { createdAt: created }));
    await createCustomerOrderCancellationRequest({
      organizationPrisma: prisma,
      customerUserId: CUSTOMER_A,
      orderIdParam: ORDER_ID,
      now,
    });
    await approveAdminOrderCancellationRequest({
      organizationPrisma: prisma,
      staff: staffManager([BRANCH_ID]),
      orderIdParam: ORDER_ID,
      now,
    });
    assert.equal(prisma.getOrder().status, OrderStatus.CANCELLED);
    assert.equal(prisma.getStockRestoreCount(), 0);
  });

  it('EMPLOYEE cannot approve cancellation', async () => {
    const now = new Date();
    const prisma = buildLifecycleMock(basePaidOrder(now));
    await assert.rejects(
      () =>
        approveAdminOrderCancellationRequest({
          organizationPrisma: prisma,
          staff: staffEmployee([BRANCH_ID]),
          orderIdParam: ORDER_ID,
          now,
        }),
      (e: unknown) => e instanceof OrderError && e.code === 'CANCELLATION_REVIEW_FORBIDDEN',
    );
  });

  it('reject cancellation does not restore stock', async () => {
    const created = new Date(Date.now() - ORDER_DIRECT_CANCEL_WINDOW_MS - 1000);
    const now = new Date();
    const prisma = buildLifecycleMock(basePaidOrder(now, { createdAt: created }));
    await createCustomerOrderCancellationRequest({
      organizationPrisma: prisma,
      customerUserId: CUSTOMER_A,
      orderIdParam: ORDER_ID,
      now,
    });
    await rejectAdminOrderCancellationRequest({
      organizationPrisma: prisma,
      staff: staffAdmin(),
      orderIdParam: ORDER_ID,
      now,
    });
    assert.equal(prisma.getStockRestoreCount(), 0);
    await assert.rejects(
      () =>
        createCustomerOrderCancellationRequest({
          organizationPrisma: prisma,
          customerUserId: CUSTOMER_A,
          orderIdParam: ORDER_ID,
          now,
        }),
      (e: unknown) => e instanceof OrderError && e.code === 'CANCELLATION_REQUEST_NOT_ALLOWED',
    );
  });
});
