import type { Prisma } from '@prisma/client-organization';

export const CUSTOMER_MENU_DEFAULT_LIMIT = 20;
export const CUSTOMER_MENU_MAX_LIMIT = 50;

export function normalizeCustomerMenuSearch(raw: unknown): string | undefined {
  if (raw === undefined || raw === null) return undefined;
  const trimmed = String(raw).trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

export function buildCustomerBranchOfferingWhere(input: {
  branchId: string;
  categoryId?: string;
  search?: string;
  excludeCategoryCodes?: string[];
}): Prisma.BranchProductWhereInput {
  const categoryWhere: Prisma.CategoryWhereInput = { isActive: true };
  if (input.excludeCategoryCodes && input.excludeCategoryCodes.length > 0) {
    categoryWhere.AND = input.excludeCategoryCodes.map((code) => ({
      NOT: { code: { equals: code, mode: 'insensitive' } },
    }));
  }

  const productWhere: Prisma.ProductWhereInput = {
    isActive: true,
    category: categoryWhere,
  };

  if (input.categoryId) {
    productWhere.categoryId = input.categoryId;
  }

  const search = normalizeCustomerMenuSearch(input.search);
  if (search) {
    productWhere.OR = [
      { nameEn: { contains: search, mode: 'insensitive' } },
      { nameAr: { contains: search, mode: 'insensitive' } },
    ];
  }

  return {
    branchId: input.branchId,
    product: productWhere,
  };
}

/** Customer rails (latest / best-selling): only branch-available products. */
export function buildCustomerBranchAvailableOfferingWhere(
  branchId: string,
): Prisma.BranchProductWhereInput {
  return {
    branchId,
    isAvailable: true,
    product: {
      isActive: true,
      category: { isActive: true },
    },
  };
}

export const customerBranchOfferingOrderBy: Prisma.BranchProductOrderByWithRelationInput[] = [
  { product: { category: { sortOrder: 'asc' } } },
  { product: { category: { nameEn: 'asc' } } },
  { product: { sortOrder: 'asc' } },
  { product: { nameEn: 'asc' } },
  { product: { createdAt: 'asc' } },
  { product: { id: 'asc' } },
];

export const customerBranchCategoryWhere = (branchId: string): Prisma.CategoryWhereInput => ({
  isActive: true,
  products: {
    some: {
      isActive: true,
      branchProducts: {
        some: { branchId },
      },
    },
  },
});
