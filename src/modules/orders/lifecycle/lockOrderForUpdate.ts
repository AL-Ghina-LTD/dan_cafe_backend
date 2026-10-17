import type { Prisma } from '@prisma/client-organization';

import { OrderError } from '../errors';
import { orderDetailInclude } from '../orderInclude';

export type LockedOrder = Awaited<ReturnType<typeof lockOrderForUpdateById>>;

export async function lockOrderForUpdateById(tx: Prisma.TransactionClient, orderId: string) {
  const locked = await tx.$queryRaw<Array<{ id: string }>>`
    SELECT id FROM orders WHERE id = ${orderId}::uuid FOR UPDATE
  `;

  if (!locked[0]) {
    throw new OrderError('ORDER_NOT_FOUND', 404, 'Order not found');
  }

  const order = await tx.order.findUnique({
    where: { id: orderId },
    include: orderDetailInclude,
  });

  if (!order) {
    throw new OrderError('ORDER_NOT_FOUND', 404, 'Order not found');
  }

  return order;
}
