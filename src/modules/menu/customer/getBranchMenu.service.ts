import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';
import { BranchStatus } from '@prisma/client-organization';

import { BranchError } from '../../branches/errors';
import { parseBranchIdParam } from '../../branches/parseBranchId';
import {
  buildCustomerBranchMenu,
  type CustomerBranchMenu,
} from './branchMenuDto';

export async function getCustomerBranchMenu(input: {
  organizationPrisma: OrganizationPrismaClient;
  branchIdParam: string;
}): Promise<CustomerBranchMenu> {
  const branchId = parseBranchIdParam(input.branchIdParam);

  const branch = await input.organizationPrisma.branch.findFirst({
    where: { id: branchId, status: BranchStatus.ACTIVE },
    select: { id: true, code: true, nameEn: true, nameAr: true },
  });
  if (!branch) {
    throw new BranchError('BRANCH_NOT_FOUND', 404, 'Branch not found');
  }

  const offerings = await input.organizationPrisma.branchProduct.findMany({
    where: {
      branchId,
      isAvailable: true,
      product: {
        isActive: true,
        category: { isActive: true },
      },
    },
    include: {
      stock: { select: { quantity: true } },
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
    orderBy: [
      { product: { category: { sortOrder: 'asc' } } },
      { product: { category: { nameEn: 'asc' } } },
      { product: { sortOrder: 'asc' } },
      { product: { nameEn: 'asc' } },
      { product: { createdAt: 'asc' } },
    ],
  });

  const rows = offerings.map((row) => ({
    ...row.product,
    isAvailable: row.isAvailable,
    stockQuantity: row.stock?.quantity ?? 0,
  }));

  return buildCustomerBranchMenu(branch, rows);
}
