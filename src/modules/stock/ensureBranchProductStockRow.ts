import type { Prisma } from '@prisma/client-organization';

/** Ensures a stock balance row exists (quantity defaults to 0 on create). */
export async function ensureBranchProductStockRow(
  tx: Prisma.TransactionClient,
  branchProductId: string,
): Promise<void> {
  await tx.branchProductStock.upsert({
    where: { branchProductId },
    create: { branchProductId, quantity: 0 },
    update: {},
  });
}
