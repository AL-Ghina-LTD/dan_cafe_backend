import { randomUUID } from 'node:crypto';

import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';

import { platformPrisma } from '../../config/platformDb';
import { organizationPrismaRegistry } from '../../tenant/tenantRegistry';
import type { FcmMessagingPort } from './fcmMessaging.port';
import {
  claimNotificationOutboxBatch,
  processNotificationOutboxItem,
  recoverStaleNotificationLocks,
} from './processNotificationOutboxItem.service';

type WorkerState = {
  timer: NodeJS.Timeout | null;
  running: boolean;
  workerId: string;
};

const workers = new Map<string, WorkerState>();

function pollIntervalMs(): number {
  const raw = process.env.NOTIFICATION_OUTBOX_POLL_INTERVAL_MS;
  const parsed = raw ? Number(raw) : 5_000;
  return Number.isFinite(parsed) && parsed >= 1_000 ? parsed : 5_000;
}

function batchSize(): number {
  const raw = process.env.NOTIFICATION_OUTBOX_BATCH_SIZE;
  const parsed = raw ? Number(raw) : 10;
  return Number.isFinite(parsed) && parsed >= 1 ? Math.min(parsed, 50) : 10;
}

function lockStaleMs(): number {
  const raw = process.env.NOTIFICATION_OUTBOX_LOCK_STALE_MS;
  const parsed = raw ? Number(raw) : 120_000;
  return Number.isFinite(parsed) && parsed >= 10_000 ? parsed : 120_000;
}

function workerEnabled(): boolean {
  const raw = process.env.NOTIFICATION_OUTBOX_WORKER_ENABLED;
  if (raw === undefined) {
    return process.env.NODE_ENV !== 'test';
  }
  return raw === '1' || raw.toLowerCase() === 'true';
}

async function listOrganizationPrismaClients(): Promise<
  Array<{ organizationId: string; prisma: OrganizationPrismaClient }>
> {
  const organizations = await platformPrisma.organization.findMany({
    where: { deletedAt: null },
    select: { id: true, slug: true },
  });

  const clients: Array<{ organizationId: string; prisma: OrganizationPrismaClient }> = [];
  for (const org of organizations) {
    try {
      const prisma = await organizationPrismaRegistry.getClient(org.id, org.slug);
      clients.push({ organizationId: org.id, prisma });
    } catch (error) {
      console.warn(`Notification worker skipped org ${org.slug}:`, error);
    }
  }
  return clients;
}

async function runWorkerTick(
  organizationId: string,
  organizationPrisma: OrganizationPrismaClient,
  workerId: string,
  messaging?: FcmMessagingPort,
): Promise<void> {
  const now = new Date();
  await recoverStaleNotificationLocks({
    organizationPrisma,
    staleBefore: new Date(now.getTime() - lockStaleMs()),
    now,
  });

  const claimed = await claimNotificationOutboxBatch({
    organizationPrisma,
    workerId,
    batchSize: batchSize(),
    now,
  });

  for (const outboxId of claimed) {
    try {
      await processNotificationOutboxItem({
        organizationPrisma,
        outboxId,
        workerId,
        messaging,
        now,
      });
    } catch (error) {
      console.error(`Notification outbox ${outboxId} processing failed:`, error);
    }
  }

  if (claimed.length > 0) {
    console.info(
      `Notification worker processed ${claimed.length} item(s) for org ${organizationId}`,
    );
  }
}

async function tickAllOrganizations(messaging?: FcmMessagingPort): Promise<void> {
  const clients = await listOrganizationPrismaClients();
  const workerId = workers.get('global')?.workerId ?? `notification-worker-${randomUUID()}`;
  await Promise.all(
    clients.map(({ organizationId, prisma }) =>
      runWorkerTick(organizationId, prisma, workerId, messaging),
    ),
  );
}

export function startNotificationOutboxWorker(messaging?: FcmMessagingPort): void {
  if (!workerEnabled()) {
    return;
  }

  const workerId = `notification-worker-${randomUUID()}`;
  const state: WorkerState = { timer: null, running: false, workerId };
  workers.set('global', state);

  const schedule = () => {
    state.timer = setTimeout(async () => {
      if (state.running) {
        schedule();
        return;
      }
      state.running = true;
      try {
        await tickAllOrganizations(messaging);
      } catch (error) {
        console.error('Notification worker tick failed:', error);
      } finally {
        state.running = false;
        schedule();
      }
    }, pollIntervalMs());
    state.timer.unref();
  };

  schedule();
  console.info('Notification outbox worker started');
}

export function stopNotificationOutboxWorker(): void {
  const state = workers.get('global');
  if (state?.timer) {
    clearTimeout(state.timer);
    state.timer = null;
  }
  workers.delete('global');
}

/** Test and single-tenant hook: run worker against an organization Prisma client. */
export async function runNotificationOutboxWorkerOnce(input: {
  organizationPrisma: OrganizationPrismaClient;
  organizationId?: string;
  messaging?: FcmMessagingPort;
  now?: Date;
}): Promise<void> {
  const workerId = `notification-worker-test-${randomUUID()}`;
  await runWorkerTick(
    input.organizationId ?? 'test-org',
    input.organizationPrisma,
    workerId,
    input.messaging,
  );
}
