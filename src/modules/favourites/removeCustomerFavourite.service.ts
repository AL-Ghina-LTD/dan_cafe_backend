import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';

import { parseProductIdParam } from '../menu/parseProductId';

export type RemoveCustomerFavouriteResult = {
  productId: string;
  removed: boolean;
};

export async function removeCustomerFavourite(input: {
  organizationPrisma: OrganizationPrismaClient;
  customerUserId: string;
  productIdParam: string;
}): Promise<RemoveCustomerFavouriteResult> {
  const productId = parseProductIdParam(input.productIdParam);

  const result = await input.organizationPrisma.customerProductFavourite.deleteMany({
    where: {
      customerUserId: input.customerUserId,
      productId,
    },
  });

  return { productId, removed: result.count > 0 };
}