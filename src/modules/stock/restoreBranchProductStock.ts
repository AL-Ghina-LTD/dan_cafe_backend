import type { Prisma } from '@prisma/client-organization';

import type { StockLine } from './consumeBranchProductStock';

/** Restores sellable stock after cancel / decline / timeout / approved cancellation. */
export async function restoreBranchProductStock(
  tx: Prisma.TransactionClient,
  branchId: string,
  lines: StockLine[],
): Promise<void> {
  const sorted = [...lines].sort((a, b) => a.productId.localeCompare(b.productId));

  for (const line of sorted) {
    await tx.$queryRaw`
      SELECT s.branch_product_id
      FROM branch_product_stock s
      INNER JOIN branch_products bp ON bp.id = s.branch_product_id
      WHERE bp.branch_id = ${branchId}::uuid AND bp.product_id = ${line.productId}::uuid
      FOR UPDATE OF s
    `;

    await tx.$executeRaw`
      UPDATE branch_product_stock s
      SET quantity = s.quantity + ${line.quantity}, updated_at = NOW()
      FROM branch_products bp
      WHERE s.branch_product_id = bp.id
        AND bp.branch_id = ${branchId}::uuid
        AND bp.product_id = ${line.productId}::uuid
    `;
  }
}
