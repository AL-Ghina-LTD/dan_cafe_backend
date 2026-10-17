import type { Order, OrderItem, Prisma } from '@prisma/client-organization';

import { restoreBranchProductStock } from '../../stock/restoreBranchProductStock';
import { orderItemsToStockLines } from './orderStockLines';

type OrderWithItems = Order & { items: OrderItem[] };

/**
 * Restores consumed stock at most once per order (orders.stock_restored_at).
 * Must run inside the same transaction as the lifecycle transition.
 */
export async function restoreOrderStockOnce(
  tx: Prisma.TransactionClient,
  order: OrderWithItems,
  restoredAt: Date,
): Promise<boolean> {
  if (order.stockRestoredAt) {
    return false;
  }

  const claim = await tx.order.updateMany({
    where: { id: order.id, stockRestoredAt: null },
    data: { stockRestoredAt: restoredAt },
  });

  if (claim.count !== 1) {
    return false;
  }

  await restoreBranchProductStock(tx, order.branchId, orderItemsToStockLines(order.items));
  return true;
}
