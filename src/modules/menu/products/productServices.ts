import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';
import { Prisma } from '@prisma/client-organization';

import type { StaffAuthorizationContext } from '../../../middleware/authorization/loadStaffAuthorization';
import { MenuError } from '../errors';
import { assertCanReadMasterMenu, assertCanWriteMasterMenu } from '../menuAccess';
import { parseMenuIdParam } from '../parseMenuId';
import { toProductPublic, type ProductPublic } from './productDto';
import type { CreateProductPayload, ProductListFilters, UpdateProductPayload } from './productInput';

const categoryInclude = {
  category: {
    select: { id: true, code: true, nameEn: true, nameAr: true },
  },
};

function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002'
  );
}

async function assertActiveCategoryForProductCreate(
  prisma: OrganizationPrismaClient,
  categoryId: string,
): Promise<void> {
  const category = await prisma.category.findUnique({
    where: { id: categoryId },
    select: { id: true, isActive: true },
  });
  if (!category) {
    throw new MenuError('PRODUCT_CATEGORY_NOT_FOUND', 404, 'Category not found');
  }
  if (!category.isActive) {
    throw new MenuError(
      'PRODUCT_INVALID_DATA',
      400,
      'Products can only be created under an active category',
    );
  }
}

async function assertCategoryExists(
  prisma: OrganizationPrismaClient,
  categoryId: string,
): Promise<void> {
  const category = await prisma.category.findUnique({
    where: { id: categoryId },
    select: { id: true },
  });
  if (!category) {
    throw new MenuError('PRODUCT_CATEGORY_NOT_FOUND', 404, 'Category not found');
  }
}

export async function listAdminProducts(input: {
  organizationPrisma: OrganizationPrismaClient;
  staff: StaffAuthorizationContext;
  filters: ProductListFilters;
}): Promise<{ products: ProductPublic[] }> {
  assertCanReadMasterMenu(input.staff);

  const where: Prisma.ProductWhereInput = {};
  if (input.filters.categoryId) {
    where.categoryId = input.filters.categoryId;
  }
  if (input.filters.isActive !== undefined) {
    where.isActive = input.filters.isActive;
  }
  if (input.filters.search) {
    where.OR = [
      { code: { contains: input.filters.search, mode: 'insensitive' } },
      { nameEn: { contains: input.filters.search, mode: 'insensitive' } },
      { nameAr: { contains: input.filters.search, mode: 'insensitive' } },
    ];
  }

  const rows = await input.organizationPrisma.product.findMany({
    where,
    orderBy: [{ sortOrder: 'asc' }, { nameEn: 'asc' }, { createdAt: 'asc' }],
    include: categoryInclude,
  });

  return { products: rows.map(toProductPublic) };
}

export async function getAdminProductById(input: {
  organizationPrisma: OrganizationPrismaClient;
  staff: StaffAuthorizationContext;
  productIdParam: string;
}): Promise<ProductPublic> {
  assertCanReadMasterMenu(input.staff);
  const id = parseMenuIdParam(input.productIdParam, 'product id');

  const row = await input.organizationPrisma.product.findUnique({
    where: { id },
    include: categoryInclude,
  });
  if (!row) {
    throw new MenuError('PRODUCT_NOT_FOUND', 404, 'Product not found');
  }
  return toProductPublic(row);
}

export async function createProduct(input: {
  organizationPrisma: OrganizationPrismaClient;
  staff: StaffAuthorizationContext;
  payload: CreateProductPayload;
}): Promise<ProductPublic> {
  assertCanWriteMasterMenu(input.staff);
  await assertActiveCategoryForProductCreate(
    input.organizationPrisma,
    input.payload.categoryId,
  );

  try {
    const row = await input.organizationPrisma.product.create({
      data: {
        categoryId: input.payload.categoryId,
        code: input.payload.code,
        nameEn: input.payload.nameEn,
        nameAr: input.payload.nameAr,
        descriptionEn: input.payload.descriptionEn,
        descriptionAr: input.payload.descriptionAr,
        imageUrl: input.payload.imageUrl,
        price: input.payload.price,
        sortOrder: input.payload.sortOrder,
        isActive: input.payload.isActive,
        isCupRewardEligible: input.payload.isCupRewardEligible,
      },
      include: categoryInclude,
    });
    return toProductPublic(row);
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new MenuError(
        'PRODUCT_CODE_ALREADY_EXISTS',
        409,
        'A product with this code already exists',
      );
    }
    throw error;
  }
}

export async function updateProduct(input: {
  organizationPrisma: OrganizationPrismaClient;
  staff: StaffAuthorizationContext;
  productIdParam: string;
  payload: UpdateProductPayload;
}): Promise<ProductPublic> {
  assertCanWriteMasterMenu(input.staff);
  const id = parseMenuIdParam(input.productIdParam, 'product id');

  if (input.payload.categoryId) {
    await assertCategoryExists(input.organizationPrisma, input.payload.categoryId);
  }

  try {
    const row = await input.organizationPrisma.product.update({
      where: { id },
      data: input.payload,
      include: categoryInclude,
    });
    return toProductPublic(row);
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2025'
    ) {
      throw new MenuError('PRODUCT_NOT_FOUND', 404, 'Product not found');
    }
    if (isUniqueViolation(error)) {
      throw new MenuError(
        'PRODUCT_CODE_ALREADY_EXISTS',
        409,
        'A product with this code already exists',
      );
    }
    throw error;
  }
}

export async function patchProductStatus(input: {
  organizationPrisma: OrganizationPrismaClient;
  staff: StaffAuthorizationContext;
  productIdParam: string;
  isActive: boolean;
}): Promise<ProductPublic> {
  assertCanWriteMasterMenu(input.staff);
  const id = parseMenuIdParam(input.productIdParam, 'product id');

  try {
    const row = await input.organizationPrisma.product.update({
      where: { id },
      data: { isActive: input.isActive },
      include: categoryInclude,
    });
    return toProductPublic(row);
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2025'
    ) {
      throw new MenuError('PRODUCT_NOT_FOUND', 404, 'Product not found');
    }
    throw error;
  }
}
