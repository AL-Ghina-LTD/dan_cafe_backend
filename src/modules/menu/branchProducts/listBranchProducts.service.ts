import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';

import { BranchError } from '../../branches/errors';
import { parseBranchIdParam } from '../../branches/parseBranchId';
import type { StaffAuthorizationContext } from '../../../middleware/authorization/loadStaffAuthorization';
import { assertCanManageBranchProducts } from './branchProductAccess';
import { toBranchProductAdminItem, type BranchProductAdminItem } from './branchProductDto';

const productInclude = {
  category: {
    select: { id: true, code: true, nameEn: true, nameAr: true },
  },
};

export async function listAdminBranchProducts(input: {
  organizationPrisma: OrganizationPrismaClient;
  staff: StaffAuthorizationContext;
  branchIdParam: string;
}): Promise<{ items: BranchProductAdminItem[] }> {
  const branchId = parseBranchIdParam(input.branchIdParam);
  assertCanManageBranchProducts(input.staff, branchId);

  const branch = await input.organizationPrisma.branch.findUnique({
    where: { id: branchId },
    select: { id: true },
  });
  if (!branch) {
    throw new BranchError('BRANCH_NOT_FOUND', 404, 'Branch not found');
  }

  const [products, offerings] = await Promise.all([
    input.organizationPrisma.product.findMany({
      orderBy: [
        { category: { sortOrder: 'asc' } },
        { category: { nameEn: 'asc' } },
        { sortOrder: 'asc' },
        { nameEn: 'asc' },
        { createdAt: 'asc' },
      ],
      include: productInclude,
    }),
    input.organizationPrisma.branchProduct.findMany({
      where: { branchId },
      select: { productId: true, isAvailable: true },
    }),
  ]);

  const offeringByProductId = new Map(
    offerings.map((row) => [row.productId, { isAvailable: row.isAvailable }]),
  );

  return {
    items: products.map((product) =>
      toBranchProductAdminItem(product, offeringByProductId.get(product.id)),
    ),
  };
}
