import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';

import { BranchError } from '../../branches/errors';
import { parseBranchIdParam } from '../../branches/parseBranchId';
import type { StaffAuthorizationContext } from '../../../middleware/authorization/loadStaffAuthorization';
import { MenuError } from '../errors';
import { parseMenuIdParam } from '../parseMenuId';
import { assertCanManageBranchProducts } from './branchProductAccess';
import type { UpsertBranchProductPayload } from './branchProductInput';
import { toBranchProductAdminItem } from './branchProductDto';

const productInclude = {
  category: {
    select: { id: true, code: true, nameEn: true, nameAr: true },
  },
};

export async function upsertAdminBranchProduct(input: {
  organizationPrisma: OrganizationPrismaClient;
  staff: StaffAuthorizationContext;
  branchIdParam: string;
  productIdParam: string;
  payload: UpsertBranchProductPayload;
}) {
  const branchId = parseBranchIdParam(input.branchIdParam);
  const productId = parseMenuIdParam(input.productIdParam, 'product id');
  assertCanManageBranchProducts(input.staff, branchId);

  const branch = await input.organizationPrisma.branch.findUnique({
    where: { id: branchId },
    select: { id: true },
  });
  if (!branch) {
    throw new BranchError('BRANCH_NOT_FOUND', 404, 'Branch not found');
  }

  const product = await input.organizationPrisma.product.findUnique({
    where: { id: productId },
    include: { category: { select: { isActive: true } } },
  });
  if (!product) {
    throw new MenuError('PRODUCT_NOT_FOUND', 404, 'Product not found');
  }

  const existing = await input.organizationPrisma.branchProduct.findUnique({
    where: { branchId_productId: { branchId, productId } },
  });

  if (!input.payload.isOffered) {
    if (existing) {
      await input.organizationPrisma.branchProduct.delete({
        where: { branchId_productId: { branchId, productId } },
      });
    }
    const fullProduct = await input.organizationPrisma.product.findUniqueOrThrow({
      where: { id: productId },
      include: productInclude,
    });
    return toBranchProductAdminItem(fullProduct, undefined);
  }

  if (!existing) {
    if (!product.isActive || !product.category.isActive) {
      throw new MenuError(
        'PRODUCT_INVALID_DATA',
        400,
        'Only active products in active categories can be offered to a branch',
      );
    }
  }

  const row = await input.organizationPrisma.branchProduct.upsert({
    where: { branchId_productId: { branchId, productId } },
    create: {
      branchId,
      productId,
      isAvailable: input.payload.isAvailable,
    },
    update: {
      isAvailable: input.payload.isAvailable,
    },
    include: {
      product: { include: productInclude },
    },
  });

  return toBranchProductAdminItem(row.product, { isAvailable: row.isAvailable });
}
