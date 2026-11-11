import { randomUUID } from 'node:crypto';

import type { Prisma, PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';
import { NotificationOutboxStatus } from '@prisma/client-organization';

import type { NotificationCategory } from './notificationCategories';
import { NotificationError } from './errors';
import { renderBilingualTemplate, type NotificationTemplateParams } from './notificationTemplates';

export type OrganizationNotificationClient =
  | OrganizationPrismaClient
  | Prisma.TransactionClient;

export type EnqueueCustomerNotificationInput = {
  organizationPrisma: OrganizationNotificationClient;
  customerUserId: string;
  idempotencyKey: string;
  category: NotificationCategory;
  event: string;
  entityType: string;
  entityId?: string | null;
  orderId?: string | null;
  templateParams?: NotificationTemplateParams;
  now?: Date;
};

export type EnqueueCustomerNotificationResult = {
  outboxId: string;
  created: boolean;
  status: NotificationOutboxStatus;
};

export async function enqueueCustomerNotification(
  input: EnqueueCustomerNotificationInput,
): Promise<EnqueueCustomerNotificationResult> {
  const now = input.now ?? new Date();
  const idempotencyKey = input.idempotencyKey.trim();
  if (!idempotencyKey || idempotencyKey.length > 191) {
    throw new NotificationError('NOTIFICATION_VALIDATION_ERROR', 400, 'idempotencyKey is invalid');
  }

  const copy = renderBilingualTemplate({
    category: input.category,
    event: input.event,
    params: input.templateParams,
  });

  const existing = await input.organizationPrisma.notificationOutbox.findUnique({
    where: { idempotencyKey },
  });
  if (existing) {
    return {
      outboxId: existing.id,
      created: false,
      status: existing.status,
    };
  }

  try {
    const row = await input.organizationPrisma.notificationOutbox.create({
      data: {
        id: randomUUID(),
        idempotencyKey,
        customerUserId: input.customerUserId,
        category: input.category,
        event: input.event,
        entityType: input.entityType,
        entityId: input.entityId ?? null,
        orderId: input.orderId ?? null,
        titleEn: copy.titleEn,
        titleAr: copy.titleAr,
        bodyEn: copy.bodyEn,
        bodyAr: copy.bodyAr,
        status: NotificationOutboxStatus.PENDING,
        nextAttemptAt: now,
      },
    });
    return { outboxId: row.id, created: true, status: row.status };
  } catch (error) {
    const fallback = await input.organizationPrisma.notificationOutbox.findUnique({
      where: { idempotencyKey },
    });
    if (fallback) {
      return {
        outboxId: fallback.id,
        created: false,
        status: fallback.status,
      };
    }
    throw error;
  }
}
