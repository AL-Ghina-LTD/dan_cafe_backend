import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';

import { parseBranchIdParam } from '../branches/parseBranchId';
import { BranchError } from '../branches/errors';
import type { StaffAuthorizationContext } from '../../middleware/authorization/loadStaffAuthorization';
import { assertStaffCanReadBranchStock } from './stockAccess';
import type { BranchStockListPublic } from './stockDto';

export async function listAdminBranchStock(input: {
  organizationPrisma: OrganizationPrismaClient;
  staff: StaffAuthorizationContext;
  branchIdParam: string;
}): Promise<BranchStockListPublic> {
  const branchId = parseBranchIdParam(input.branchIdParam);
  assertStaffCanReadBranchStock(input.staff, branchId);

  const branch = await input.organizationPrisma.branch.findUnique({
    where: { id: branchId },
    select: { id: true },
  });
  if (!branch) {
    throw new BranchError('BRANCH_NOT_FOUND', 404, 'Branch not found');
  }

  const offerings = await input.organizationPrisma.branchProduct.findMany({
    where: { branchId },
    include: {
      product: {
        select: {
          id: true,
          code: true,
          nameEn: true,
          nameAr: true,
          isActive: true,
        },
      },
      stock: { select: { quantity: true } },
    },
    orderBy: [{ product: { nameEn: 'asc' } }, { product: { code: 'asc' } }],
  });

  return {
    branchId,
    items: offerings.map((row) => ({
      productId: row.productId,
      productCode: row.product.code,
      productNameEn: row.product.nameEn,
      productNameAr: row.product.nameAr,
      productIsActive: row.product.isActive,
      isOffered: true as const,
      isAvailable: row.isAvailable,
      quantity: row.stock?.quantity ?? 0,
    })),
  };
}
