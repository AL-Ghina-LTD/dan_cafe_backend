import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';
import { BranchStatus } from '@prisma/client-organization';

import { BranchError } from '../branches/errors';
import { parseBranchIdParam } from '../branches/parseBranchId';
import { customerMenuProductFromFavourite } from './mapFavouriteMenuProducts';
import type { CustomerMenuProduct } from '../menu/customer/branchMenuDto';

export type CustomerFavouritesList = {
  products: CustomerMenuProduct[];
};

export async function listCustomerFavourites(input: {
  organizationPrisma: OrganizationPrismaClient;
  customerUserId: string;
  branchIdParam: string;
}): Promise<CustomerFavouritesList> {
  const branchId = parseBranchIdParam(input.branchIdParam);

  const branch = await input.organizationPrisma.branch.findFirst({
    where: { id: branchId, status: BranchStatus.ACTIVE },
    select: { id: true },
  });
  if (!branch) {
    throw new BranchError('BRANCH_NOT_FOUND', 404, 'Branch not found');
  }

  const favourites = await input.organizationPrisma.customerProductFavourite.findMany({
    where: { customerUserId: input.customerUserId },
    orderBy: { createdAt: 'desc' },
    select: {
      product: {
        include: {
          category: {
            select: {
              id: true,
              code: true,
              nameEn: true,
              nameAr: true,
              sortOrder: true,
              createdAt: true,
              isActive: true,
            },
          },
        },
      },
    },
  });

  if (favourites.length === 0) {
    return { products: [] };
  }

  const productIds = favourites.map((row) => row.product.id);
  const offerings = await input.organizationPrisma.branchProduct.findMany({
    where: {
      branchId,
      productId: { in: productIds },
    },
    select: { productId: true, isAvailable: true },
  });
  const availabilityByProductId = new Map(
    offerings.map((row) => [row.productId, row.isAvailable] as const),
  );

  const products: CustomerMenuProduct[] = favourites.map((row) =>
    customerMenuProductFromFavourite({
      product: row.product,
      branchIsAvailable: availabilityByProductId.has(row.product.id)
        ? availabilityByProductId.get(row.product.id)!
        : null,
    }),
  );

  return { products };
}