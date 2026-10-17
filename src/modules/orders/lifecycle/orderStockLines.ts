import type { OrderItem } from '@prisma/client-organization';

import type { StockLine } from '../../stock/consumeBranchProductStock';

export function orderItemsToStockLines(items: OrderItem[]): StockLine[] {
  return items.map((item) => ({
    productId: item.productId,
    quantity: item.quantity,
  }));
}
