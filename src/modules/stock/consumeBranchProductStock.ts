import type { Prisma } from '@prisma/client-organization';

import { OrderError } from '../orders/errors';

export type StockLine = { productId: string; quantity: number };

/**
 * Atomically verifies and decrements sellable stock inside the caller's transaction.
 * Locks rows in deterministic productId order (FOR UPDATE) to reduce deadlock risk.
 *
 * Deferred: reservation before external payment (see TECHNICAL_DOCUMENTATION §30).
 */
export async function consumeBranchProductStock(
  tx: Prisma.TransactionClient,
  branchId: string,
  lines: StockLine[],
): Promise<void> {
  const sorted = [...lines].sort((a, b) => a.productId.localeCompare(b.productId));

  type LockedRow = {
    branchProductId: string;
    productId: string;
    requested: number;
  };
  const locked: LockedRow[] = [];

  for (const line of sorted) {
    const rows = await tx.$queryRaw<Array<{ branch_product_id: string; quantity: number }>>`
      SELECT s.branch_product_id, s.quantity
      FROM branch_product_stock s
      INNER JOIN branch_products bp ON bp.id = s.branch_product_id
      WHERE bp.branch_id = ${branchId}::uuid AND bp.product_id = ${line.productId}::uuid
      FOR UPDATE OF s
    `;

    const row = rows[0];
    if (!row || row.quantity < line.quantity) {
      throw new OrderError(
        'ORDER_INSUFFICIENT_STOCK',
        400,
        'Insufficient stock for one or more products at this branch',
      );
    }

    locked.push({
      branchProductId: row.branch_product_id,
      productId: line.productId,
      requested: line.quantity,
    });
  }

  for (const item of locked) {
    const affected = await tx.$executeRaw`
      UPDATE branch_product_stock
      SET quantity = quantity - ${item.requested}, updated_at = NOW()
      WHERE branch_product_id = ${item.branchProductId}::uuid
        AND quantity >= ${item.requested}
    `;
    if (Number(affected) !== 1) {
      throw new OrderError(
        'ORDER_INSUFFICIENT_STOCK',
        400,
        'Insufficient stock for one or more products at this branch',
      );
    }
  }
}
