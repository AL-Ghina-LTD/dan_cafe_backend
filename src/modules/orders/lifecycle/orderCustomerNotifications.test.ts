import assert from 'node:assert/strict';
import { describe, it, afterEach } from 'node:test';

import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';
import {
  BranchAcceptanceStatus,
  CancellationRequestStatus,
  NotificationOutboxStatus,
  OrderStatus,
  OrganizationUserStatus,
  PaymentStatus,
  type NotificationOutbox,
} from '@prisma/client-organization';

import { enqueueOrderCustomerNotification } from '../../notifications/enqueueOrderCustomerNotification.service';
import {
  buildOrderNotificationIdempotencyKey,
  ORDER_NOTIFICATION_EVENTS,
} from '../../notifications/orderNotificationEvents';
import { renderBilingualTemplate } from '../../notifications/notificationTemplates';
import { ORDER_SOCKET_EVENTS } from '../../../sockets/orderSocketEvents';
import {
  CANCELLATION_SOURCE,
  CANCELLED_BY_ACTOR,
} from '../../../sockets/orderCancellationSocketMeta';
import {
  resetOrderSocketIoGetterForTest,
  setOrderSocketIoGetterForTest,
  type OrderRealtimePayload,
} from '../../../sockets/dispatchOrderSocketEvent';
import { branchRoomName, customerRoomName } from '../../../sockets/socketRooms';
import { acceptAdminOrder } from './branchAcceptOrder.service';
import { declineAdminOrder } from './branchDeclineOrder.service';
import { cancelCustomerOrderDirect } from './customerDirectCancelOrder.service';
import { approveAdminOrderCancellationRequest } from './approveCancellationRequest.service';
import { OrderError } from '../errors';
import { updateAdminOrderFulfillmentStatus } from './updateFulfillmentStatus.service';
import { ORDER_DIRECT_CANCEL_WINDOW_MS } from './constants';

const ORG_ID = '3d01f6ff-e90e-4981-84e1-b5533f7c5615';
const CUSTOMER_A = '11111111-1111-4111-8111-111111111111';
const BRANCH_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ORDER_ID = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const PRODUCT_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

type MockOrder = Record<string, unknown>;

type OutboxRow = NotificationOutbox;

function staffAdmin() {
  return { userId: 'admin', roles: ['ADMIN'], assignedBranchIds: [], isOrganizationAdmin: true };
}

function buildLifecycleMockWithOutbox(initial: MockOrder) {
  const stockRestoreCount = { n: 0 };
  let order: MockOrder = { ...initial };
  let cancellationRequest: Record<string, unknown> | null =
    (initial.cancellationRequest as Record<string, unknown> | null) ?? null;
  const outbox: OutboxRow[] = [];

  const tx = {
    $queryRaw: async () => [{ id: order.id }],
    notificationOutbox: {
      findUnique: async (args: { where: { idempotencyKey: string } }) =>
        outbox.find((row) => row.idempotencyKey === args.where.idempotencyKey) ?? null,
      create: async (args: { data: Partial<OutboxRow> & { id: string; idempotencyKey: string } }) => {
        const row = {
          attemptCount: 0,
          devicesAttempted: 0,
          devicesSucceeded: 0,
          lockedAt: null,
          lockedBy: null,
          lastError: null,
          sentAt: null,
          createdAt: new Date(),
          updatedAt: new Date(),
          status: NotificationOutboxStatus.PENDING,
          nextAttemptAt: new Date(),
          ...args.data,
        } as OutboxRow;
        outbox.push(row);
        return row;
      },
    },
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
          status?: string | { not: string };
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
        if (
          where.status === OrderStatus.READY &&
          order.status === OrderStatus.READY &&
          args.data.status === OrderStatus.COMPLETED
        ) {
          order = { ...order, ...args.data };
          return { count: 1 };
        }
        if (where.status === OrderStatus.CONFIRMED && order.status === OrderStatus.CONFIRMED) {
          order = { ...order, ...args.data };
          return { count: 1 };
        }
        if (where.status === OrderStatus.PREPARING && order.status === OrderStatus.PREPARING) {
          order = { ...order, ...args.data };
          return { count: 1 };
        }
        if (
          typeof where.status === 'object' &&
          where.status?.not === OrderStatus.CANCELLED &&
          order.status !== OrderStatus.CANCELLED
        ) {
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
    customerNotificationPreference: {
      upsert: async (args: { create: Record<string, unknown> }) => ({
        customerUserId: args.create.customerUserId,
        orderManagementEnabled: true,
        systemAlertsEnabled: true,
        loyaltyRewardsEnabled: true,
        promotionsEnabled: false,
        generalUpdatesEnabled: false,
        promotionsOptedInAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      }),
    },
    loyaltyTransaction: { findFirst: async () => null },
    $executeRaw: async () => 1,
  };

  const prisma = {
    $transaction: async (fn: (inner: typeof tx) => Promise<unknown>) => fn(tx),
    getOrder: () => order,
    getOutbox: () => outbox,
  };

  return prisma as unknown as OrganizationPrismaClient & {
    getOrder: () => MockOrder;
    getOutbox: () => OutboxRow[];
  };
}

function basePaidOrder(now: Date, overrides: Partial<MockOrder> = {}): MockOrder {
  return {
    id: ORDER_ID,
    customerUserId: CUSTOMER_A,
    branchId: BRANCH_ID,
    orderNumber: 'DC-42',
    status: OrderStatus.PENDING,
    paymentStatus: PaymentStatus.PAID,
    branchAcceptanceStatus: BranchAcceptanceStatus.AWAITING_RESPONSE,
    branchResponseDeadlineAt: new Date(now.getTime() + 600_000),
    createdAt: now,
    updatedAt: now,
    paidAt: now,
    currencyCode: 'SAR',
    subtotalAmountMinor: 100,
    totalAmountMinor: 100,
    pickupAt: now,
    branchTimezone: 'UTC',
    branchCode: 'B1',
    branchNameEn: 'B',
    branchNameAr: 'B',
    stockRestoredAt: null,
    pickupQrConsumedAt: null,
    pickupQrTokenHash: null,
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
    loyaltyPointsRedeemed: 0,
    cupRewardUsed: false,
    ...overrides,
  };
}

describe('order customer notifications (Phase 3)', () => {
  for (const event of Object.values(ORDER_NOTIFICATION_EVENTS)) {
    it(`renders EN/AR template for ${event}`, () => {
      const copy = renderBilingualTemplate({
        category: 'order_management',
        event,
        params: { orderNumber: '99' },
      });
      assert.ok(copy.bodyEn.includes('99'));
      assert.ok(copy.bodyAr.includes('99'));
    });
  }

  it('uses stable idempotency keys per order and event', () => {
    const a = buildOrderNotificationIdempotencyKey(ORDER_ID, ORDER_NOTIFICATION_EVENTS.placed);
    const b = buildOrderNotificationIdempotencyKey(ORDER_ID, ORDER_NOTIFICATION_EVENTS.placed);
    const c = buildOrderNotificationIdempotencyKey(ORDER_ID, ORDER_NOTIFICATION_EVENTS.ready);
    assert.equal(a, b);
    assert.notEqual(a, c);
  });

  it('enqueues order.placed outbox row (create-order hook)', async () => {
    const now = new Date();
    const prisma = buildLifecycleMockWithOutbox(basePaidOrder(now));
    await prisma.$transaction(async (db) =>
      enqueueOrderCustomerNotification({
        db: db as OrganizationPrismaClient,
        customerUserId: CUSTOMER_A,
        orderId: ORDER_ID,
        orderNumber: 'DC-251108-000001',
        event: ORDER_NOTIFICATION_EVENTS.placed,
        now,
      }),
    );
    assert.equal(prisma.getOutbox().length, 1);
    assert.equal(prisma.getOutbox()[0].event, ORDER_NOTIFICATION_EVENTS.placed);
    assert.equal(
      prisma.getOutbox()[0].idempotencyKey,
      buildOrderNotificationIdempotencyKey(ORDER_ID, ORDER_NOTIFICATION_EVENTS.placed),
    );
  });

  it('enqueues branch_accepted for successful accept only once', async () => {
    const now = new Date();
    const prisma = buildLifecycleMockWithOutbox(basePaidOrder(now));
    await acceptAdminOrder({
      organizationPrisma: prisma,
      staff: staffAdmin(),
      orderIdParam: ORDER_ID,
      now,
    });
    assert.equal(prisma.getOutbox().length, 1);
    assert.equal(prisma.getOutbox()[0].event, ORDER_NOTIFICATION_EVENTS.branchAccepted);
    assert.equal(prisma.getOutbox()[0].customerUserId, CUSTOMER_A);
    assert.equal(prisma.getOutbox()[0].orderId, ORDER_ID);

    await acceptAdminOrder({
      organizationPrisma: prisma,
      staff: staffAdmin(),
      orderIdParam: ORDER_ID,
      now,
    });
    assert.equal(prisma.getOutbox().length, 1);
  });

  it('enqueues branch_declined (not cancelled) on decline', async () => {
    const now = new Date();
    const prisma = buildLifecycleMockWithOutbox(basePaidOrder(now));
    await declineAdminOrder({
      organizationPrisma: prisma,
      staff: staffAdmin(),
      orderIdParam: ORDER_ID,
      now,
    });
    assert.equal(prisma.getOutbox().length, 1);
    assert.equal(prisma.getOutbox()[0].event, ORDER_NOTIFICATION_EVENTS.branchDeclined);
  });

  it('enqueues branch_timeout on lazy deadline finalization', async () => {
    const now = new Date();
    const prisma = buildLifecycleMockWithOutbox(
      basePaidOrder(now, {
        branchResponseDeadlineAt: new Date(now.getTime() - 1_000),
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
      (error: unknown) => error instanceof OrderError,
    );
    assert.equal(prisma.getOutbox().length, 1);
    assert.equal(prisma.getOutbox()[0].event, ORDER_NOTIFICATION_EVENTS.branchTimeout);
  });

  it('enqueues order.cancelled on direct customer cancel', async () => {
    const now = new Date();
    const prisma = buildLifecycleMockWithOutbox(
      basePaidOrder(now, { createdAt: new Date(now.getTime() - 60_000) }),
    );
    await cancelCustomerOrderDirect({
      organizationPrisma: prisma,
      customerUserId: CUSTOMER_A,
      orderIdParam: ORDER_ID,
      now,
    });
    assert.equal(prisma.getOutbox()[0].event, ORDER_NOTIFICATION_EVENTS.cancelled);
  });

  it('does not enqueue on expired direct cancel window', async () => {
    const now = new Date();
    const prisma = buildLifecycleMockWithOutbox(
      basePaidOrder(now, {
        createdAt: new Date(now.getTime() - ORDER_DIRECT_CANCEL_WINDOW_MS - 1_000),
      }),
    );
    await assert.rejects(() =>
      cancelCustomerOrderDirect({
        organizationPrisma: prisma,
        customerUserId: CUSTOMER_A,
        orderIdParam: ORDER_ID,
        now,
      }),
    );
    assert.equal(prisma.getOutbox().length, 0);
  });

  it('enqueues preparing and ready on fulfillment transitions', async () => {
    const now = new Date();
    const prisma = buildLifecycleMockWithOutbox(
      basePaidOrder(now, {
        status: OrderStatus.CONFIRMED,
        branchAcceptanceStatus: BranchAcceptanceStatus.ACCEPTED,
      }),
    );
    await updateAdminOrderFulfillmentStatus({
      organizationPrisma: prisma,
      staff: staffAdmin(),
      orderIdParam: ORDER_ID,
      targetStatusRaw: 'PREPARING',
      now,
    });
    await updateAdminOrderFulfillmentStatus({
      organizationPrisma: prisma,
      staff: staffAdmin(),
      orderIdParam: ORDER_ID,
      targetStatusRaw: 'READY',
      now,
    });
    const events = prisma.getOutbox().map((row) => row.event);
    assert.deepEqual(events, [
      ORDER_NOTIFICATION_EVENTS.preparing,
      ORDER_NOTIFICATION_EVENTS.ready,
    ]);
  });

  it('enqueues cancelled on approved cancellation request', async () => {
    const now = new Date();
    const prisma = buildLifecycleMockWithOutbox(
      basePaidOrder(now, {
        status: OrderStatus.CONFIRMED,
        branchAcceptanceStatus: BranchAcceptanceStatus.ACCEPTED,
        cancellationRequest: {
          id: 'req-1',
          status: CancellationRequestStatus.PENDING,
          requestedReason: 'Changed plans',
          requestedAt: now,
          reviewedAt: null,
          reviewNote: null,
          reviewedByUserId: null,
        },
      }),
    );
    await approveAdminOrderCancellationRequest({
      organizationPrisma: prisma,
      staff: staffAdmin(),
      orderIdParam: ORDER_ID,
      now,
    });
    assert.equal(prisma.getOutbox()[0].event, ORDER_NOTIFICATION_EVENTS.cancelled);
  });
});

type SocketEmitted = { room: string; event: string; payload: OrderRealtimePayload };

function createRecordingIo() {
  const emissions: SocketEmitted[] = [];
  const io = {
    to(room: string) {
      return {
        emit(event: string, payload: OrderRealtimePayload) {
          emissions.push({ room, event, payload });
        },
      };
    },
  };
  return { io, emissions };
}

describe('order socket dispatch (Phase 2)', () => {
  afterEach(() => {
    resetOrderSocketIoGetterForTest();
  });

  it('emits branch_accepted to branch and customer rooms after commit (FCM unchanged)', async () => {
    const { io, emissions } = createRecordingIo();
    setOrderSocketIoGetterForTest(() => io as never);
    const now = new Date();
    const prisma = buildLifecycleMockWithOutbox(basePaidOrder(now));

    await acceptAdminOrder({
      organizationPrisma: prisma,
      organizationId: ORG_ID,
      staff: staffAdmin(),
      orderIdParam: ORDER_ID,
      now,
    });
    assert.equal(prisma.getOutbox().length, 1);

    await acceptAdminOrder({
      organizationPrisma: prisma,
      organizationId: ORG_ID,
      staff: staffAdmin(),
      orderIdParam: ORDER_ID,
      now,
    });
    assert.equal(prisma.getOutbox().length, 1);
    assert.equal(emissions.length, 2);
    assert.equal(emissions[0]!.payload.event, ORDER_SOCKET_EVENTS.branchAccepted);
    assert.ok(emissions.some((e) => e.room === branchRoomName(ORG_ID, BRANCH_ID)));
    assert.ok(emissions.some((e) => e.room === customerRoomName(ORG_ID, CUSTOMER_A)));
  });

  it('emits order.cancelled on direct cancel', async () => {
    const { io, emissions } = createRecordingIo();
    setOrderSocketIoGetterForTest(() => io as never);
    const now = new Date();
    const prisma = buildLifecycleMockWithOutbox(
      basePaidOrder(now, { createdAt: new Date(now.getTime() - 60_000) }),
    );
    await cancelCustomerOrderDirect({
      organizationPrisma: prisma,
      organizationId: ORG_ID,
      customerUserId: CUSTOMER_A,
      orderIdParam: ORDER_ID,
      now,
    });
    assert.equal(prisma.getOutbox()[0].event, ORDER_NOTIFICATION_EVENTS.cancelled);
    const cancelEmit = emissions.find((e) => e.payload.event === ORDER_SOCKET_EVENTS.cancelled);
    assert.ok(cancelEmit);
    assert.equal(cancelEmit!.payload.cancellationSource, CANCELLATION_SOURCE.directCustomerCancel);
    assert.equal(cancelEmit!.payload.cancelledByActor, CANCELLED_BY_ACTOR.customer);
    assert.ok(cancelEmit!.payload.orderNumber);
  });

  it('does not emit when organizationId is omitted', async () => {
    const { io, emissions } = createRecordingIo();
    setOrderSocketIoGetterForTest(() => io as never);
    const now = new Date();
    const prisma = buildLifecycleMockWithOutbox(basePaidOrder(now));
    await acceptAdminOrder({
      organizationPrisma: prisma,
      staff: staffAdmin(),
      orderIdParam: ORDER_ID,
      now,
    });
    assert.equal(emissions.length, 0);
    assert.equal(prisma.getOutbox().length, 1);
  });

  it('does not emit when Socket.IO is unavailable (REST still succeeds)', async () => {
    setOrderSocketIoGetterForTest(() => null);
    const now = new Date();
    const prisma = buildLifecycleMockWithOutbox(basePaidOrder(now));
    const result = await acceptAdminOrder({
      organizationPrisma: prisma,
      organizationId: ORG_ID,
      staff: staffAdmin(),
      orderIdParam: ORDER_ID,
      now,
    });
    assert.equal(result.changed, true);
    assert.equal(prisma.getOutbox().length, 1);
  });
});
