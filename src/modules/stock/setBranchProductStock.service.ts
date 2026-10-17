import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';

import { parseBranchIdParam } from '../branches/parseBranchId';
import { BranchError } from '../branches/errors';
import { parseMenuIdParam } from '../menu/parseMenuId';
import { MenuError } from '../menu/errors';
import type { StaffAuthorizationContext } from '../../middleware/authorization/loadStaffAuthorization';
import { assertStaffCanUpdateBranchStock } from './stockAccess';
import { StockError } from './errors';
import { MAX_BRANCH_PRODUCT_STOCK_QUANTITY } from './stockLimits';
import { ensureBranchProductStockRow } from './ensureBranchProductStockRow';

export type SetBranchProductStockResult = {
  branchId: string;
  productId: string;
  quantity: number;
};

export async function setAdminBranchProductStock(input: {
  organizationPrisma: OrganizationPrismaClient;
  staff: StaffAuthorizationContext;
  branchIdParam: string;
  productIdParam: string;
  quantity: number;
}): Promise<SetBranchProductStockResult> {
  const branchId = parseBranchIdParam(input.branchIdParam);
  const productId = parseMenuIdParam(input.productIdParam, 'product id');
  assertStaffCanUpdateBranchStock(input.staff, branchId);

  if (!Number.isInteger(input.quantity) || input.quantity < 0) {
    throw new StockError('STOCK_INVALID_QUANTITY', 400, 'quantity must be a non-negative integer');
  }
  if (input.quantity > MAX_BRANCH_PRODUCT_STOCK_QUANTITY) {
    throw new StockError(
      'STOCK_INVALID_QUANTITY',
      400,
      `quantity cannot exceed ${MAX_BRANCH_PRODUCT_STOCK_QUANTITY}`,
    );
  }

  const branch = await input.organizationPrisma.branch.findUnique({
    where: { id: branchId },
    select: { id: true },
  });
  if (!branch) {
    throw new BranchError('BRANCH_NOT_FOUND', 404, 'Branch not found');
  }

  const product = await input.organizationPrisma.product.findUnique({
    where: { id: productId },
    select: { id: true },
  });
  if (!product) {
    throw new MenuError('PRODUCT_NOT_FOUND', 404, 'Product not found');
  }

  const offering = await input.organizationPrisma.branchProduct.findUnique({
    where: { branchId_productId: { branchId, productId } },
    select: { id: true },
  });
  if (!offering) {
    throw new StockError(
      'STOCK_PRODUCT_NOT_OFFERED',
      400,
      'Product is not offered at this branch',
    );
  }

  const row = await input.organizationPrisma.$transaction(async (tx) => {
    await ensureBranchProductStockRow(tx, offering.id);
    return tx.branchProductStock.update({
      where: { branchProductId: offering.id },
      data: { quantity: input.quantity },
      select: { quantity: true },
    });
  });

  return { branchId, productId, quantity: row.quantity };
}
