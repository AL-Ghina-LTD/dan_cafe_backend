import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';
import {
  CustomerDeviceLocale,
  NotificationOutboxStatus,
  type NotificationOutbox,
} from '@prisma/client-organization';

import type { NotificationCategory } from './notificationCategories';
import {
  ensureCustomerNotificationPreferences,
  isCategoryEnabledForCustomer,
} from './notificationPreferences.service';
import { buildFcmDataPayload } from './notificationPayload';
import { computeNextAttemptAt } from './notificationBackoff';
import type { FcmMessagingPort } from './fcmMessaging.port';

function resolveMessaging(messaging?: FcmMessagingPort): FcmMessagingPort {
  if (messaging) {
    return messaging;
  }
  const { defaultFcmMessagingPort } = require('./firebaseFcmMessaging.adapter') as typeof import('./firebaseFcmMessaging.adapter');
  return defaultFcmMessagingPort;
}

type OrgDb = OrganizationPrismaClient;

type RawOutboxRow = Record<string, unknown>;

function mapOutboxRow(row: RawOutboxRow): NotificationOutbox {
  return {
    id: row.id as string,
    idempotencyKey: (row.idempotency_key ?? row.idempotencyKey) as string,
    customerUserId: (row.customer_user_id ?? row.customerUserId) as string,
    category: row.category as string,
    event: row.event as string,
    entityType: (row.entity_type ?? row.entityType) as string,
    entityId: (row.entity_id ?? row.entityId ?? null) as string | null,
    orderId: (row.order_id ?? row.orderId ?? null) as string | null,
    titleEn: (row.title_en ?? row.titleEn) as string,
    titleAr: (row.title_ar ?? row.titleAr) as string,
    bodyEn: (row.body_en ?? row.bodyEn) as string,
    bodyAr: (row.body_ar ?? row.bodyAr) as string,
    status: row.status as NotificationOutboxStatus,
    attemptCount: Number(row.attempt_count ?? row.attemptCount ?? 0),
    nextAttemptAt: new Date((row.next_attempt_at ?? row.nextAttemptAt) as string | Date),
    lockedAt: row.locked_at || row.lockedAt ? new Date((row.locked_at ?? row.lockedAt) as string | Date) : null,
    lockedBy: (row.locked_by ?? row.lockedBy ?? null) as string | null,
    lastError: (row.last_error ?? row.lastError ?? null) as string | null,
    sentAt: row.sent_at || row.sentAt ? new Date((row.sent_at ?? row.sentAt) as string | Date) : null,
    devicesAttempted: Number(row.devices_attempted ?? row.devicesAttempted ?? 0),
    devicesSucceeded: Number(row.devices_succeeded ?? row.devicesSucceeded ?? 0),
    createdAt: new Date((row.created_at ?? row.createdAt) as string | Date),
    updatedAt: new Date((row.updated_at ?? row.updatedAt) as string | Date),
  };
}

function localeToCode(locale: CustomerDeviceLocale): 'en' | 'ar' {
  return locale === CustomerDeviceLocale.AR ? 'ar' : 'en';
}

function isProcessableStatus(row: NotificationOutbox, workerId: string, now: Date): boolean {
  if (row.nextAttemptAt > now) {
    return false;
  }
  if (
    row.status === NotificationOutboxStatus.PENDING ||
    row.status === NotificationOutboxStatus.FAILED ||
    row.status === NotificationOutboxStatus.PARTIAL
  ) {
    return true;
  }
  return (
    row.status === NotificationOutboxStatus.PROCESSING &&
    row.lockedBy === workerId
  );
}

type PreparedDelivery = {
  outboxId: string;
  attemptCount: number;
  messages: Parameters<FcmMessagingPort['sendBatch']>[0];
  devicesAttempted: number;
};

export async function processNotificationOutboxItem(input: {
  organizationPrisma: OrganizationPrismaClient;
  outboxId: string;
  workerId: string;
  messaging?: FcmMessagingPort;
  now?: Date;
}): Promise<void> {
  const now = input.now ?? new Date();
  const messaging = resolveMessaging(input.messaging);

  const prepared = await input.organizationPrisma.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<RawOutboxRow[]>`
      SELECT *
      FROM notification_outbox
      WHERE id = ${input.outboxId}::uuid
      FOR UPDATE
    `;
    const row = rows[0] ? mapOutboxRow(rows[0]) : undefined;
    if (!row || !isProcessableStatus(row, input.workerId, now)) {
      return null;
    }

    if (
      row.status !== NotificationOutboxStatus.PROCESSING ||
      row.lockedBy !== input.workerId
    ) {
      await tx.notificationOutbox.update({
        where: { id: row.id },
        data: {
          status: NotificationOutboxStatus.PROCESSING,
          lockedAt: now,
          lockedBy: input.workerId,
        },
      });
    }

    const preference = await ensureCustomerNotificationPreferences(tx as OrgDb, row.customerUserId);
    const category = row.category as NotificationCategory;
    if (!isCategoryEnabledForCustomer(preference, category)) {
      await tx.notificationOutbox.update({
        where: { id: row.id },
        data: {
          status: NotificationOutboxStatus.SKIPPED_PREFERENCE,
          lockedAt: null,
          lockedBy: null,
          sentAt: now,
        },
      });
      return null;
    }

    const devices = await tx.customerDeviceToken.findMany({
      where: {
        customerUserId: row.customerUserId,
        revokedAt: null,
      },
    });

    if (devices.length === 0) {
      const attemptCount = row.attemptCount + 1;
      const noDevicesMaxAttempts = 16;
      if (attemptCount >= noDevicesMaxAttempts) {
        await tx.notificationOutbox.update({
          where: { id: row.id },
          data: {
            status: NotificationOutboxStatus.SKIPPED_NO_DEVICES,
            attemptCount,
            lockedAt: null,
            lockedBy: null,
            lastError: 'No active device tokens',
            sentAt: now,
          },
        });
      } else {
        await tx.notificationOutbox.update({
          where: { id: row.id },
          data: {
            status: NotificationOutboxStatus.PENDING,
            attemptCount,
            nextAttemptAt: computeNextAttemptAt(attemptCount, now),
            lockedAt: null,
            lockedBy: null,
            lastError: 'No active device tokens',
          },
        });
      }
      return null;
    }

    const dataPayload = buildFcmDataPayload({
      type: category,
      event: row.event,
      entityType: row.entityType,
      orderId: row.orderId,
      entityId: row.entityId,
    });

    const messages = devices.map((device) => {
      const locale = localeToCode(device.locale);
      const title = locale === 'ar' ? row.titleAr : row.titleEn;
      const body = locale === 'ar' ? row.bodyAr : row.bodyEn;
      return {
        token: device.fcmToken,
        deviceTokenRowId: device.id,
        title,
        body,
        data: dataPayload,
        platform: device.platform === 'IOS' ? ('ios' as const) : ('android' as const),
      };
    });

    return {
      outboxId: row.id,
      attemptCount: row.attemptCount,
      messages,
      devicesAttempted: devices.length,
    } satisfies PreparedDelivery;
  });

  if (!prepared) {
    return;
  }

  const result = await messaging.sendBatch(prepared.messages);

  await input.organizationPrisma.$transaction(async (tx) => {
    const row = await tx.notificationOutbox.findUnique({
      where: { id: prepared.outboxId },
    });
    if (!row || row.lockedBy !== input.workerId) {
      return;
    }

    if (result.invalidDeviceTokenRowIds.length > 0) {
      await tx.customerDeviceToken.updateMany({
        where: { id: { in: result.invalidDeviceTokenRowIds } },
        data: { revokedAt: now },
      });
    }

    const attemptCount = prepared.attemptCount + 1;
    const devicesAttempted = prepared.devicesAttempted;
    const devicesSucceeded = result.successCount;

    let status: NotificationOutboxStatus;
    let nextAttemptAt = now;
    let lastError: string | null = null;
    let sentAt: Date | null = null;

    if (devicesSucceeded === 0 && result.failureCount > 0) {
      status = NotificationOutboxStatus.FAILED;
      nextAttemptAt = computeNextAttemptAt(attemptCount, now);
      lastError = 'All device deliveries failed';
    } else if (devicesSucceeded < devicesAttempted) {
      status = NotificationOutboxStatus.PARTIAL;
      nextAttemptAt = computeNextAttemptAt(attemptCount, now);
      lastError = 'Partial FCM delivery failure';
    } else {
      status = NotificationOutboxStatus.SENT;
      sentAt = now;
    }

    await tx.notificationOutbox.update({
      where: { id: prepared.outboxId },
      data: {
        status,
        attemptCount,
        nextAttemptAt,
        lastError,
        sentAt,
        devicesAttempted,
        devicesSucceeded,
        lockedAt: null,
        lockedBy: null,
      },
    });
  });
}

export async function claimNotificationOutboxBatch(input: {
  organizationPrisma: OrganizationPrismaClient;
  workerId: string;
  batchSize: number;
  now?: Date;
}): Promise<string[]> {
  const now = input.now ?? new Date();
  return input.organizationPrisma.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id
      FROM notification_outbox
      WHERE status IN ('PENDING', 'FAILED', 'PARTIAL')
        AND next_attempt_at <= ${now}
      ORDER BY created_at ASC
      LIMIT ${input.batchSize}
      FOR UPDATE SKIP LOCKED
    `;

    const ids = rows.map((row) => row.id);
    if (ids.length === 0) {
      return [];
    }

    await tx.notificationOutbox.updateMany({
      where: { id: { in: ids } },
      data: {
        status: NotificationOutboxStatus.PROCESSING,
        lockedAt: now,
        lockedBy: input.workerId,
      },
    });

    return ids;
  });
}

export async function recoverStaleNotificationLocks(input: {
  organizationPrisma: OrganizationPrismaClient;
  staleBefore: Date;
  now?: Date;
}): Promise<number> {
  const now = input.now ?? new Date();
  const updated = await input.organizationPrisma.notificationOutbox.updateMany({
    where: {
      status: NotificationOutboxStatus.PROCESSING,
      lockedAt: { lt: input.staleBefore },
    },
    data: {
      status: NotificationOutboxStatus.PENDING,
      lockedAt: null,
      lockedBy: null,
      nextAttemptAt: now,
    },
  });
  return updated.count;
}
