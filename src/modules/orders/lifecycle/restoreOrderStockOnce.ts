import type { Order, OrderItem, Prisma } from '@prisma/client-organization';

type OrderWithItems = Order & { items: OrderItem[] };

/**
 * Availability-only inventory: no quantity restoration on cancel/decline/timeout.
 * Kept for call-site compatibility with order lifecycle services.
 */
export async function restoreOrderStockOnce(
  _tx: Prisma.TransactionClient,
  _order: OrderWithItems,
  _restoredAt: Date,
): Promise<boolean> {
  return false;
}
