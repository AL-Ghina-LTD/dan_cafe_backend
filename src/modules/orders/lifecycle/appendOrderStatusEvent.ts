import type { OrderStatus, Prisma } from '@prisma/client-organization';
import { randomUUID } from 'node:crypto';

export async function appendOrderStatusEvent(
  tx: Prisma.TransactionClient,
  input: {
    orderId: string;
    fromStatus: OrderStatus | null;
    toStatus: OrderStatus;
    actorUserId?: string | null;
    actorRoleKey?: string | null;
    note?: string | null;
  },
): Promise<void> {
  await tx.orderStatusEvent.create({
    data: {
      id: randomUUID(),
      orderId: input.orderId,
      fromStatus: input.fromStatus,
      toStatus: input.toStatus,
      actorUserId: input.actorUserId ?? null,
      actorRoleKey: input.actorRoleKey ?? null,
      note: input.note ?? null,
    },
  });
}
