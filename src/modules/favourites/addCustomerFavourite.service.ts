import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';
import { Prisma } from '@prisma/client-organization';

import { parseProductIdParam } from '../menu/parseProductId';
import { FavouriteError } from './errors';

export type AddCustomerFavouriteResult = {
  productId: string;
  created: boolean;
};

async function assertFavouritableProduct(
  organizationPrisma: OrganizationPrismaClient,
  productId: string,
): Promise<void> {
  const product = await organizationPrisma.product.findFirst({
    where: {
      id: productId,
      isActive: true,
      category: { isActive: true },
    },
    select: { id: true },
  });
  if (!product) {
    throw new FavouriteError('PRODUCT_NOT_FOUND', 404, 'Product not found');
  }
}

export async function addCustomerFavourite(input: {
  organizationPrisma: OrganizationPrismaClient;
  customerUserId: string;
  productIdParam: string;
}): Promise<AddCustomerFavouriteResult> {
  const productId = parseProductIdParam(input.productIdParam);
  await assertFavouritableProduct(input.organizationPrisma, productId);

  try {
    await input.organizationPrisma.customerProductFavourite.create({
      data: {
        customerUserId: input.customerUserId,
        productId,
      },
    });
    return { productId, created: true };
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    ) {
      return { productId, created: false };
    }
    throw error;
  }
}