import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';
import { BranchStatus } from '@prisma/client-organization';

import { BranchError } from '../../branches/errors';
import { parseBranchIdParam } from '../../branches/parseBranchId';
import { normalizeListLimit, normalizeListPage } from '../../orders/listPagination';
import {
  buildCustomerBranchOfferingWhere,
  customerBranchOfferingOrderBy,
  CUSTOMER_MENU_DEFAULT_LIMIT,
  CUSTOMER_MENU_MAX_LIMIT,
  normalizeCustomerMenuSearch,
} from './branchMenuQuery';
import { loadCustomerFavouriteProductIds } from '../../favourites/customerFavouriteProductIds';
import {
  applyFavouriteFlagsToMenuProducts,
  toCustomerMenuProduct,
  type CustomerBranchMenu,
  type MenuProductRow,
} from './branchMenuDto';

export async function getCustomerBranchMenu(input: {
  organizationPrisma: OrganizationPrismaClient;
  branchIdParam: string;
  customerUserId?: string;
  page?: number;
  limit?: number;
  search?: string;
  categoryId?: string;
  excludeCategoryCodes?: string[];
}): Promise<CustomerBranchMenu> {
  const branchId = parseBranchIdParam(input.branchIdParam);
  const page = normalizeListPage(input.page);
  const limit = normalizeListLimit(input.limit, CUSTOMER_MENU_MAX_LIMIT, CUSTOMER_MENU_DEFAULT_LIMIT);
  const skip = (page - 1) * limit;
  const search = normalizeCustomerMenuSearch(input.search);
  const categoryId = input.categoryId?.trim() || undefined;
  const excludeCategoryCodes =
    input.excludeCategoryCodes && input.excludeCategoryCodes.length > 0
      ? input.excludeCategoryCodes
      : undefined;

  const branch = await input.organizationPrisma.branch.findFirst({
    where: { id: branchId, status: BranchStatus.ACTIVE },
    select: { id: true, code: true, nameEn: true, nameAr: true },
  });
  if (!branch) {
    throw new BranchError('BRANCH_NOT_FOUND', 404, 'Branch not found');
  }

  const where = buildCustomerBranchOfferingWhere({
    branchId,
    categoryId,
    search,
    excludeCategoryCodes,
  });

  const [total, offerings] = await Promise.all([
    input.organizationPrisma.branchProduct.count({ where }),
    input.organizationPrisma.branchProduct.findMany({
      where,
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
      orderBy: customerBranchOfferingOrderBy,
      skip,
      take: limit,
    }),
  ]);

  const rows: MenuProductRow[] = offerings.map((row) => ({
    ...row.product,
    isAvailable: row.isAvailable,
  }));

  const totalPages = total === 0 ? 0 : Math.ceil(total / limit);

  let products = rows.map((row) => toCustomerMenuProduct(row));
  if (input.customerUserId) {
    const favouriteIds = await loadCustomerFavouriteProductIds({
      organizationPrisma: input.organizationPrisma,
      customerUserId: input.customerUserId,
      productIds: products.map((product) => product.id),
    });
    products = applyFavouriteFlagsToMenuProducts(products, favouriteIds);
  }

  return {
    branch,
    products,
    pagination: {
      page,
      limit,
      total,
      totalPages,
      hasNextPage: page < totalPages,
    },
  };
}
