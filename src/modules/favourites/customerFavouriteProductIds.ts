import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';

/** Batch-load favourite product ids for a customer (menu isFavourite flags). */
export async function loadCustomerFavouriteProductIds(input: {
  organizationPrisma: OrganizationPrismaClient;
  customerUserId: string;
  productIds: string[];
}): Promise<Set<string>> {
  const ids = [...new Set(input.productIds.filter((id) => id.length > 0))];
  if (ids.length === 0) {
    return new Set();
  }

  const rows = await input.organizationPrisma.customerProductFavourite.findMany({
    where: {
      customerUserId: input.customerUserId,
      productId: { in: ids },
    },
    select: { productId: true },
  });

  return new Set(rows.map((row) => row.productId));
}