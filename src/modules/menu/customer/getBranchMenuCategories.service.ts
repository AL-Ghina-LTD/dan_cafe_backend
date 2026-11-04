import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';
import { BranchStatus } from '@prisma/client-organization';

import { BranchError } from '../../branches/errors';
import { parseBranchIdParam } from '../../branches/parseBranchId';
import { customerBranchCategoryWhere } from './branchMenuQuery';

export type CustomerMenuCategorySummary = {
  id: string;
  code: string;
  nameEn: string;
  nameAr: string;
  imageUrl: string | null;
  sortOrder: number;
};

export type CustomerBranchMenuCategories = {
  categories: CustomerMenuCategorySummary[];
};

export async function getCustomerBranchMenuCategories(input: {
  organizationPrisma: OrganizationPrismaClient;
  branchIdParam: string;
}): Promise<CustomerBranchMenuCategories> {
  const branchId = parseBranchIdParam(input.branchIdParam);

  const branch = await input.organizationPrisma.branch.findFirst({
    where: { id: branchId, status: BranchStatus.ACTIVE },
    select: { id: true },
  });
  if (!branch) {
    throw new BranchError('BRANCH_NOT_FOUND', 404, 'Branch not found');
  }

  const rows = await input.organizationPrisma.category.findMany({
    where: customerBranchCategoryWhere(branchId),
    select: {
      id: true,
      code: true,
      nameEn: true,
      nameAr: true,
      imageUrl: true,
      sortOrder: true,
    },
    orderBy: [{ sortOrder: 'asc' }, { nameEn: 'asc' }, { id: 'asc' }],
  });

  return { categories: rows };
}
