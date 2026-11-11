import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { describe, it } from 'node:test';

import {
  CustomerDeviceLocale,
  CustomerDevicePlatform,
  NotificationOutboxStatus,
  type CustomerNotificationPreference,
  type NotificationOutbox,
  type PrismaClient as OrganizationPrismaClient,
} from '@prisma/client-organization';

import { getSurfaceOpenApiDocument } from '../../swagger/openApiSurfaces';
import { computeNextAttemptAt } from './notificationBackoff';
import { enqueueCustomerNotification } from './enqueueCustomerNotification.service';
import type { FcmMessagingPort, FcmMulticastMessage, FcmSendBatchResult } from './fcmMessaging.port';
import { buildFcmDataPayload } from './notificationPayload';
import {
  ANDROID_ORDER_NOTIFICATION_CHANNEL_ID,
  buildFirebaseSendMessage,
} from './fcmSendPayload';
import {
  getCustomerNotificationPreferences,
  updateCustomerNotificationPreferences,
} from './notificationPreferences.service';
import { renderBilingualTemplate } from './notificationTemplates';
import {
  claimNotificationOutboxBatch,
  processNotificationOutboxItem,
  recoverStaleNotificationLocks,
} from './processNotificationOutboxItem.service';

const USER_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ORDER_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const NOW = new Date('2026-11-08T12:00:00.000Z');

type DeviceRow = {
  id: string;
  customerUserId: string;
  fcmToken: string;
  installationId: string;
  platform: CustomerDevicePlatform;
  appVersion: string | null;
  locale: CustomerDeviceLocale;
  lastSeenAt: Date;
  revokedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

function createMockMessaging(
  behavior: (
    messages: FcmMulticastMessage[],
  ) => FcmSendBatchResult = (messages) => ({
    successCount: messages.length,
    failureCount: 0,
    invalidDeviceTokenRowIds: [],
  }),
): FcmMessagingPort & { lastBatch: FcmMulticastMessage[] | null } {
  const port: FcmMessagingPort & { lastBatch: FcmMulticastMessage[] | null } = {
    lastBatch: null,
    async sendBatch(messages) {
      port.lastBatch = messages;
      return behavior(messages);
    },
  };
  return port;
}

function createMockPrisma(input?: {
  devices?: DeviceRow[];
  outbox?: NotificationOutbox[];
  preferences?: CustomerNotificationPreference[];
}): OrganizationPrismaClient & {
  _outbox: NotificationOutbox[];
  _devices: DeviceRow[];
  _preferences: CustomerNotificationPreference[];
} {
  const outbox = [...(input?.outbox ?? [])];
  const devices = [...(input?.devices ?? [])];
  const preferences = [...(input?.preferences ?? [])];

  const buildClient = () => {
    const tx = {
      $queryRaw: async (strings: TemplateStringsArray, ...values: unknown[]) => {
        const sql = strings.join('');
        if (sql.includes('FOR UPDATE SKIP LOCKED')) {
          const now = values[0] as Date;
          const limit = values[1] as number;
          return outbox
            .filter(
              (row) =>
                (row.status === NotificationOutboxStatus.PENDING ||
                  row.status === NotificationOutboxStatus.FAILED ||
                  row.status === NotificationOutboxStatus.PARTIAL) &&
                row.nextAttemptAt <= now,
            )
            .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
            .slice(0, limit)
            .map((row) => ({ id: row.id }));
        }
        if (sql.includes('WHERE id =')) {
          const id = values[0] as string;
          const row = outbox.find((entry) => entry.id === id);
          return row ? [row] : [];
        }
        return [];
      },
      notificationOutbox: {
        findUnique: async (args: { where: { id?: string; idempotencyKey?: string } }) => {
          if (args.where.id) {
            return outbox.find((row) => row.id === args.where.id) ?? null;
          }
          if (args.where.idempotencyKey) {
            return outbox.find((row) => row.idempotencyKey === args.where.idempotencyKey) ?? null;
          }
          return null;
        },
        findUniqueOrThrow: async (args: { where: { idempotencyKey: string } }) => {
          const row = outbox.find((entry) => entry.idempotencyKey === args.where.idempotencyKey);
          if (!row) throw new Error('not found');
          return row;
        },
        create: async (args: { data: Partial<NotificationOutbox> & { id: string } }) => {
          const row = {
            attemptCount: 0,
            devicesAttempted: 0,
            devicesSucceeded: 0,
            lockedAt: null,
            lockedBy: null,
            lastError: null,
            sentAt: null,
            entityId: null,
            orderId: null,
            createdAt: NOW,
            updatedAt: NOW,
            ...args.data,
          } as NotificationOutbox;
          outbox.push(row);
          return row;
        },
        update: async (args: { where: { id: string }; data: Partial<NotificationOutbox> }) => {
          const index = outbox.findIndex((row) => row.id === args.where.id);
          if (index < 0) throw new Error('not found');
          outbox[index] = { ...outbox[index], ...args.data, updatedAt: NOW };
          return outbox[index];
        },
        updateMany: async (args: {
          where: { id?: { in: string[] }; status?: NotificationOutboxStatus; lockedAt?: { lt: Date } };
          data: Partial<NotificationOutbox>;
        }) => {
          let count = 0;
          for (const row of outbox) {
            const idMatch = !args.where.id?.in || args.where.id.in.includes(row.id);
            const statusMatch = !args.where.status || row.status === args.where.status;
            const lockedMatch =
              !args.where.lockedAt?.lt || (row.lockedAt != null && row.lockedAt < args.where.lockedAt.lt);
            if (idMatch && statusMatch && lockedMatch) {
              Object.assign(row, args.data, { updatedAt: NOW });
              count += 1;
            }
          }
          return { count };
        },
      },
      customerNotificationPreference: {
        upsert: async (args: {
          where: { customerUserId: string };
          create: Omit<CustomerNotificationPreference, 'createdAt' | 'updatedAt'>;
          update: Record<string, never>;
        }) => {
          let row = preferences.find((p) => p.customerUserId === args.where.customerUserId);
          if (!row) {
            row = {
              ...args.create,
              createdAt: NOW,
              updatedAt: NOW,
            };
            preferences.push(row);
          }
          return row;
        },
        update: async (args: {
          where: { customerUserId: string };
          data: Partial<CustomerNotificationPreference>;
        }) => {
          const index = preferences.findIndex((p) => p.customerUserId === args.where.customerUserId);
          if (index < 0) throw new Error('missing preference');
          preferences[index] = { ...preferences[index], ...args.data, updatedAt: NOW };
          return preferences[index];
        },
      },
      customerDeviceToken: {
        findMany: async (args: { where: { customerUserId: string; revokedAt: null } }) =>
          devices.filter(
            (d) =>
              d.customerUserId === args.where.customerUserId &&
              d.revokedAt === args.where.revokedAt,
          ),
        updateMany: async (args: { where: { id: { in: string[] } }; data: { revokedAt: Date } }) => {
          let count = 0;
          for (const device of devices) {
            if (args.where.id.in.includes(device.id)) {
              device.revokedAt = args.data.revokedAt;
              count += 1;
            }
          }
          return { count };
        },
      },
    };

    return {
      ...tx,
      $transaction: async (fn: (inner: typeof tx) => Promise<unknown>) => fn(tx),
      notificationOutbox: tx.notificationOutbox,
      customerNotificationPreference: tx.customerNotificationPreference,
      customerDeviceToken: tx.customerDeviceToken,
    };
  };

  const client = buildClient();
  return Object.assign(client, { _outbox: outbox, _devices: devices, _preferences: preferences }) as never;
}

function device(partial: Partial<DeviceRow> & Pick<DeviceRow, 'id' | 'installationId' | 'fcmToken'>): DeviceRow {
  return {
    customerUserId: USER_A,
    platform: CustomerDevicePlatform.ANDROID,
    appVersion: null,
    locale: CustomerDeviceLocale.EN,
    lastSeenAt: NOW,
    revokedAt: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...partial,
  };
}

describe('notification engine (Phase 2)', () => {
  it('render bilingual order templates (EN/AR)', () => {
    const copy = renderBilingualTemplate({
      category: 'order_management',
      event: 'order.test',
      params: { orderNumber: '42' },
    });
    assert.match(copy.bodyEn, /order 42/);
    assert.ok(copy.bodyAr.includes('42'));
    assert.match(copy.titleAr, /دان/);
  });

  it('buildFcmDataPayload uses string values only', () => {
    const data = buildFcmDataPayload({
      type: 'order_management',
      event: 'order.test',
      entityType: 'order',
      orderId: ORDER_ID,
    });
    assert.equal(typeof data.type, 'string');
    assert.equal(data.orderId, ORDER_ID);
  });

  it('Android FCM payload uses high-importance channel and sound for all order events', () => {
    for (const event of [
      'order.placed',
      'order.cancelled',
      'order.branch_accepted',
      'order.preparing',
    ]) {
      const payload = buildFirebaseSendMessage({
        token: 'test-token',
        deviceTokenRowId: 'device-1',
        title: 'Title',
        body: 'Body',
        data: { type: 'order_management', event, entityType: 'order', orderId: ORDER_ID },
        platform: 'android',
      });
      assert.equal(payload.android.notification.channelId, ANDROID_ORDER_NOTIFICATION_CHANNEL_ID);
      assert.equal(payload.android.priority, 'high');
      assert.equal(payload.android.notification.priority, 'high');
      assert.equal(payload.android.notification.sound, 'default');
      assert.equal(payload.android.notification.visibility, 'public');
      assert.equal(payload.notification.title, 'Title');
      assert.equal(payload.data.event, event);
    }
  });

  it('enqueue is idempotent on idempotency key', async () => {
    const prisma = createMockPrisma();
    const first = await enqueueCustomerNotification({
      organizationPrisma: prisma,
      customerUserId: USER_A,
      idempotencyKey: 'idem-1',
      category: 'order_management',
      event: 'order.test',
      entityType: 'order',
      orderId: ORDER_ID,
      templateParams: { orderNumber: '1' },
      now: NOW,
    });
    const second = await enqueueCustomerNotification({
      organizationPrisma: prisma,
      customerUserId: USER_A,
      idempotencyKey: 'idem-1',
      category: 'order_management',
      event: 'order.test',
      entityType: 'order',
      orderId: ORDER_ID,
      templateParams: { orderNumber: '1' },
      now: NOW,
    });
    assert.equal(first.created, true);
    assert.equal(second.created, false);
    assert.equal(first.outboxId, second.outboxId);
    assert.equal(prisma._outbox.length, 1);
  });

  it('delivers to multiple devices with locale-specific copy', async () => {
    const outboxId = randomUUID();
    const prisma = createMockPrisma({
      outbox: [
        {
          id: outboxId,
          idempotencyKey: 'idem-multi',
          customerUserId: USER_A,
          category: 'order_management',
          event: 'order.test',
          entityType: 'order',
          entityId: null,
          orderId: ORDER_ID,
          titleEn: 'Dan Cafe',
          titleAr: 'دان كافيه',
          bodyEn: 'EN body',
          bodyAr: 'AR body',
          status: NotificationOutboxStatus.PENDING,
          attemptCount: 0,
          nextAttemptAt: NOW,
          lockedAt: null,
          lockedBy: null,
          lastError: null,
          sentAt: null,
          devicesAttempted: 0,
          devicesSucceeded: 0,
          createdAt: NOW,
          updatedAt: NOW,
        },
      ],
      devices: [
        device({ id: 'd1', installationId: 'i1', fcmToken: 'token-1', locale: CustomerDeviceLocale.EN }),
        device({
          id: 'd2',
          installationId: 'i2',
          fcmToken: 'token-2',
          locale: CustomerDeviceLocale.AR,
          platform: CustomerDevicePlatform.IOS,
        }),
      ],
    });
    const messaging = createMockMessaging();
    await processNotificationOutboxItem({
      organizationPrisma: prisma,
      outboxId,
      workerId: 'w1',
      messaging,
      now: NOW,
    });
    assert.equal(messaging.lastBatch?.length, 2);
    assert.equal(messaging.lastBatch?.[0].body, 'EN body');
    assert.equal(messaging.lastBatch?.[1].body, 'AR body');
    assert.equal(prisma._outbox[0].status, NotificationOutboxStatus.SENT);
    assert.equal(prisma._outbox[0].devicesSucceeded, 2);
  });

  it('retries order.placed when no device token yet, then delivers after registration', async () => {
    const outboxId = randomUUID();
    const prisma = createMockPrisma({
      outbox: [
        {
          id: outboxId,
          idempotencyKey: 'idem-placed',
          customerUserId: USER_A,
          category: 'order_management',
          event: 'order.placed',
          entityType: 'order',
          entityId: ORDER_ID,
          orderId: ORDER_ID,
          titleEn: 'Order received',
          titleAr: 'تم استلام الطلب',
          bodyEn: 'We received your order.',
          bodyAr: 'استلمنا طلبك.',
          status: NotificationOutboxStatus.PENDING,
          attemptCount: 0,
          nextAttemptAt: NOW,
          lockedAt: null,
          lockedBy: null,
          lastError: null,
          sentAt: null,
          devicesAttempted: 0,
          devicesSucceeded: 0,
          createdAt: NOW,
          updatedAt: NOW,
        },
      ],
      devices: [],
    });
    const messaging = createMockMessaging();
    await processNotificationOutboxItem({
      organizationPrisma: prisma,
      outboxId,
      workerId: 'w1',
      messaging,
      now: NOW,
    });
    assert.equal(messaging.lastBatch, null);
    assert.equal(prisma._outbox[0].status, NotificationOutboxStatus.PENDING);
    assert.equal(prisma._outbox[0].lastError, 'No active device tokens');
    assert.ok(prisma._outbox[0].nextAttemptAt > NOW);

    prisma._devices.push(
      device({ id: 'd1', installationId: 'i1', fcmToken: 'token-1' }),
    );
    prisma._outbox[0].status = NotificationOutboxStatus.PENDING;
    prisma._outbox[0].nextAttemptAt = NOW;

    await processNotificationOutboxItem({
      organizationPrisma: prisma,
      outboxId,
      workerId: 'w2',
      messaging,
      now: new Date(NOW.getTime() + 60_000),
    });
    const batch = messaging.lastBatch as FcmMulticastMessage[] | null;
    assert.ok(batch && batch.length === 1);
    assert.equal(batch![0].data.event, 'order.placed');
    assert.equal(prisma._outbox[0].status, NotificationOutboxStatus.SENT);
  });

  it('blocks promotions without opt-in (SKIPPED_PREFERENCE)', async () => {
    const outboxId = randomUUID();
    const prisma = createMockPrisma({
      outbox: [
        {
          id: outboxId,
          idempotencyKey: 'idem-promo',
          customerUserId: USER_A,
          category: 'promotions',
          event: 'promotion.test',
          entityType: 'promotion',
          entityId: 'p1',
          orderId: null,
          titleEn: 'Offer',
          titleAr: 'عرض',
          bodyEn: 'Sale',
          bodyAr: 'تخفيض',
          status: NotificationOutboxStatus.PENDING,
          attemptCount: 0,
          nextAttemptAt: NOW,
          lockedAt: null,
          lockedBy: null,
          lastError: null,
          sentAt: null,
          devicesAttempted: 0,
          devicesSucceeded: 0,
          createdAt: NOW,
          updatedAt: NOW,
        },
      ],
      devices: [device({ id: 'd1', installationId: 'i1', fcmToken: 'token-1' })],
    });
    const messaging = createMockMessaging();
    await processNotificationOutboxItem({
      organizationPrisma: prisma,
      outboxId,
      workerId: 'w1',
      messaging,
      now: NOW,
    });
    assert.equal(messaging.lastBatch, null);
    assert.equal(prisma._outbox[0].status, NotificationOutboxStatus.SKIPPED_PREFERENCE);
  });

  it('revokes invalid FCM tokens after delivery', async () => {
    const outboxId = randomUUID();
    const prisma = createMockPrisma({
      outbox: [
        {
          id: outboxId,
          idempotencyKey: 'idem-invalid',
          customerUserId: USER_A,
          category: 'order_management',
          event: 'order.test',
          entityType: 'order',
          entityId: null,
          orderId: ORDER_ID,
          titleEn: 'T',
          titleAr: 'T',
          bodyEn: 'B',
          bodyAr: 'B',
          status: NotificationOutboxStatus.PENDING,
          attemptCount: 0,
          nextAttemptAt: NOW,
          lockedAt: null,
          lockedBy: null,
          lastError: null,
          sentAt: null,
          devicesAttempted: 0,
          devicesSucceeded: 0,
          createdAt: NOW,
          updatedAt: NOW,
        },
      ],
      devices: [device({ id: 'bad-device', installationId: 'i1', fcmToken: 'bad-token' })],
    });
    const messaging = createMockMessaging(() => ({
      successCount: 0,
      failureCount: 1,
      invalidDeviceTokenRowIds: ['bad-device'],
    }));
    await processNotificationOutboxItem({
      organizationPrisma: prisma,
      outboxId,
      workerId: 'w1',
      messaging,
      now: NOW,
    });
    assert.ok(prisma._devices[0].revokedAt);
    assert.equal(prisma._outbox[0].status, NotificationOutboxStatus.FAILED);
  });

  it('marks partial delivery and schedules retry', async () => {
    const outboxId = randomUUID();
    const prisma = createMockPrisma({
      outbox: [
        {
          id: outboxId,
          idempotencyKey: 'idem-partial',
          customerUserId: USER_A,
          category: 'order_management',
          event: 'order.test',
          entityType: 'order',
          entityId: null,
          orderId: ORDER_ID,
          titleEn: 'T',
          titleAr: 'T',
          bodyEn: 'B',
          bodyAr: 'B',
          status: NotificationOutboxStatus.PENDING,
          attemptCount: 0,
          nextAttemptAt: NOW,
          lockedAt: null,
          lockedBy: null,
          lastError: null,
          sentAt: null,
          devicesAttempted: 0,
          devicesSucceeded: 0,
          createdAt: NOW,
          updatedAt: NOW,
        },
      ],
      devices: [
        device({ id: 'd1', installationId: 'i1', fcmToken: 't1' }),
        device({ id: 'd2', installationId: 'i2', fcmToken: 't2' }),
      ],
    });
    const messaging = createMockMessaging((messages) => ({
      successCount: 1,
      failureCount: 1,
      invalidDeviceTokenRowIds: [],
    }));
    await processNotificationOutboxItem({
      organizationPrisma: prisma,
      outboxId,
      workerId: 'w1',
      messaging,
      now: NOW,
    });
    assert.equal(prisma._outbox[0].status, NotificationOutboxStatus.PARTIAL);
    assert.ok(prisma._outbox[0].nextAttemptAt > NOW);
  });

  it('recover stale processing locks', async () => {
    const prisma = createMockPrisma({
      outbox: [
        {
          id: randomUUID(),
          idempotencyKey: 'stale',
          customerUserId: USER_A,
          category: 'order_management',
          event: 'order.test',
          entityType: 'order',
          entityId: null,
          orderId: null,
          titleEn: 'T',
          titleAr: 'T',
          bodyEn: 'B',
          bodyAr: 'B',
          status: NotificationOutboxStatus.PROCESSING,
          attemptCount: 0,
          nextAttemptAt: NOW,
          lockedAt: new Date(NOW.getTime() - 300_000),
          lockedBy: 'stale-worker',
          lastError: null,
          sentAt: null,
          devicesAttempted: 0,
          devicesSucceeded: 0,
          createdAt: NOW,
          updatedAt: NOW,
        },
      ],
    });
    const recovered = await recoverStaleNotificationLocks({
      organizationPrisma: prisma,
      staleBefore: new Date(NOW.getTime() - 60_000),
      now: NOW,
    });
    assert.equal(recovered, 1);
    assert.equal(prisma._outbox[0].status, NotificationOutboxStatus.PENDING);
  });

  it('worker processes claimed outbox end-to-end', async () => {
    const prisma = createMockPrisma({
      devices: [device({ id: 'd1', installationId: 'i1', fcmToken: 'token-1' })],
    });
    await enqueueCustomerNotification({
      organizationPrisma: prisma,
      customerUserId: USER_A,
      idempotencyKey: 'worker-idem',
      category: 'order_management',
      event: 'order.test',
      entityType: 'order',
      orderId: ORDER_ID,
      templateParams: { orderNumber: '9' },
      now: NOW,
    });
    const messaging = createMockMessaging();
    const workerId = 'worker-test';
    const claimed = await claimNotificationOutboxBatch({
      organizationPrisma: prisma,
      workerId,
      batchSize: 10,
      now: NOW,
    });
    for (const outboxId of claimed) {
      await processNotificationOutboxItem({
        organizationPrisma: prisma,
        outboxId,
        workerId,
        messaging,
        now: NOW,
      });
    }
    assert.equal(prisma._outbox[0].status, NotificationOutboxStatus.SENT);
    assert.ok(messaging.lastBatch);
  });

  it('claim batch respects concurrency (SKIP LOCKED simulation)', async () => {
    const prisma = createMockPrisma({
      outbox: [
        {
          id: randomUUID(),
          idempotencyKey: 'c1',
          customerUserId: USER_A,
          category: 'order_management',
          event: 'order.test',
          entityType: 'order',
          entityId: null,
          orderId: null,
          titleEn: 'T',
          titleAr: 'T',
          bodyEn: 'B',
          bodyAr: 'B',
          status: NotificationOutboxStatus.PENDING,
          attemptCount: 0,
          nextAttemptAt: NOW,
          lockedAt: null,
          lockedBy: null,
          lastError: null,
          sentAt: null,
          devicesAttempted: 0,
          devicesSucceeded: 0,
          createdAt: NOW,
          updatedAt: NOW,
        },
        {
          id: randomUUID(),
          idempotencyKey: 'c2',
          customerUserId: USER_A,
          category: 'order_management',
          event: 'order.test',
          entityType: 'order',
          entityId: null,
          orderId: null,
          titleEn: 'T',
          titleAr: 'T',
          bodyEn: 'B',
          bodyAr: 'B',
          status: NotificationOutboxStatus.PENDING,
          attemptCount: 0,
          nextAttemptAt: NOW,
          lockedAt: null,
          lockedBy: null,
          lastError: null,
          sentAt: null,
          devicesAttempted: 0,
          devicesSucceeded: 0,
          createdAt: NEW_DATE(1),
          updatedAt: NOW,
        },
      ],
    });
    const batch = await claimNotificationOutboxBatch({
      organizationPrisma: prisma,
      workerId: 'w1',
      batchSize: 1,
      now: NOW,
    });
    assert.equal(batch.length, 1);
    assert.equal(prisma._outbox.filter((r) => r.status === NotificationOutboxStatus.PROCESSING).length, 1);
  });

  it('preferences default and promotions opt-in timestamp', async () => {
    const prisma = createMockPrisma();
    const defaults = await getCustomerNotificationPreferences(prisma, USER_A);
    assert.equal(defaults.promotions, false);
    assert.equal(defaults.orderManagement, true);

    const updated = await updateCustomerNotificationPreferences({
      organizationPrisma: prisma,
      customerUserId: USER_A,
      patch: { promotions: true },
      now: NOW,
    });
    assert.equal(updated.promotions, true);
    assert.equal(updated.promotionsOptedInAt, NOW.toISOString());
  });

  it('exponential backoff increases delay', () => {
    const first = computeNextAttemptAt(1, NOW);
    const second = computeNextAttemptAt(2, NOW);
    assert.ok(second.getTime() - NOW.getTime() > first.getTime() - NOW.getTime());
  });

  it('tenant isolation uses separate organization stores', async () => {
    const orgA = createMockPrisma();
    const orgB = createMockPrisma();
    await enqueueCustomerNotification({
      organizationPrisma: orgA,
      customerUserId: USER_A,
      idempotencyKey: 'tenant-a',
      category: 'order_management',
      event: 'order.test',
      entityType: 'order',
      now: NOW,
    });
    await enqueueCustomerNotification({
      organizationPrisma: orgB,
      customerUserId: USER_A,
      idempotencyKey: 'tenant-a',
      category: 'order_management',
      event: 'order.test',
      entityType: 'order',
      now: NOW,
    });
    assert.equal(orgA._outbox.length, 1);
    assert.equal(orgB._outbox.length, 1);
  });

  it('customer OpenAPI documents notification preference routes', () => {
    const doc = getSurfaceOpenApiDocument('customer');
    const paths = Object.keys(doc.paths);
    assert.ok(paths.includes('/api/me/notification-preferences'));
  });
});

function NEW_DATE(offsetMs: number): Date {
  return new Date(NOW.getTime() + offsetMs);
}
