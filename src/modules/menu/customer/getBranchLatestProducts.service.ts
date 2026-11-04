import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';
import { BranchStatus } from '@prisma/client-organization';

import { BranchError } from '../../branches/errors';
import { parseBranchIdParam } from '../../branches/parseBranchId';
import { buildCustomerBranchAvailableOfferingWhere } from './branchMenuQuery';
import {
  toCustomerMenuProduct,
  type CustomerMenuProduct,
} from './branchMenuDto';

const LATEST_PRODUCTS_LIMIT = 5;

export type CustomerBranchLatestProducts = {
  products: CustomerMenuProduct[];
};

export async function getCustomerBranchLatestProducts(input: {
  organizationPrisma: OrganizationPrismaClient;
  branchIdParam: string;
}): Promise<CustomerBranchLatestProducts> {
  const branchId = parseBranchIdParam(input.branchIdParam);

  const branch = await input.organizationPrisma.branch.findFirst({
    where: { id: branchId, status: BranchStatus.ACTIVE },
    select: { id: true },
  });
  if (!branch) {
    throw new BranchError('BRANCH_NOT_FOUND', 404, 'Branch not found');
  }

  const offerings = await input.organizationPrisma.branchProduct.findMany({
    where: buildCustomerBranchAvailableOfferingWhere(branchId),
    include: {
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
            },
          },
        },
      },
    },
    orderBy: [{ product: { createdAt: 'desc' } }],
    take: LATEST_PRODUCTS_LIMIT,
  });

  const products = offerings.map((row) =>
    toCustomerMenuProduct({
      ...row.product,
      isAvailable: row.isAvailable,
    }),
  );

  return { products };
}
