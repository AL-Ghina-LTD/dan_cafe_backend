import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';
import { Prisma } from '@prisma/client-organization';

import type { StaffAuthorizationContext } from '../../../middleware/authorization/loadStaffAuthorization';
import { MenuError } from '../errors';
import { assertCanReadMasterMenu, assertCanWriteMasterMenu } from '../menuAccess';
import { parseMenuIdParam } from '../parseMenuId';
import { toCategoryPublic, type CategoryPublic } from './categoryDto';
import type { CreateCategoryPayload, UpdateCategoryPayload } from './categoryInput';

function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002'
  );
}

export async function listAdminCategories(input: {
  organizationPrisma: OrganizationPrismaClient;
  staff: StaffAuthorizationContext;
  isActive?: boolean;
}): Promise<{ categories: CategoryPublic[] }> {
  assertCanReadMasterMenu(input.staff);

  const rows = await input.organizationPrisma.category.findMany({
    where: input.isActive === undefined ? {} : { isActive: input.isActive },
    orderBy: [{ sortOrder: 'asc' }, { nameEn: 'asc' }, { createdAt: 'asc' }],
  });

  return { categories: rows.map(toCategoryPublic) };
}

export async function createCategory(input: {
  organizationPrisma: OrganizationPrismaClient;
  staff: StaffAuthorizationContext;
  payload: CreateCategoryPayload;
}): Promise<CategoryPublic> {
  assertCanWriteMasterMenu(input.staff);
  try {
    const row = await input.organizationPrisma.category.create({ data: input.payload });
    return toCategoryPublic(row);
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new MenuError(
        'CATEGORY_CODE_ALREADY_EXISTS',
        409,
        'A category with this code already exists',
      );
    }
    throw error;
  }
}

export async function updateCategory(input: {
  organizationPrisma: OrganizationPrismaClient;
  staff: StaffAuthorizationContext;
  categoryIdParam: string;
  payload: UpdateCategoryPayload;
}): Promise<CategoryPublic> {
  assertCanWriteMasterMenu(input.staff);
  const id = parseMenuIdParam(input.categoryIdParam, 'category id');

  try {
    const row = await input.organizationPrisma.category.update({
      where: { id },
      data: input.payload,
    });
    return toCategoryPublic(row);
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2025'
    ) {
      throw new MenuError('CATEGORY_NOT_FOUND', 404, 'Category not found');
    }
    if (isUniqueViolation(error)) {
      throw new MenuError(
        'CATEGORY_CODE_ALREADY_EXISTS',
        409,
        'A category with this code already exists',
      );
    }
    throw error;
  }
}

export async function patchCategoryStatus(input: {
  organizationPrisma: OrganizationPrismaClient;
  staff: StaffAuthorizationContext;
  categoryIdParam: string;
  isActive: boolean;
}): Promise<CategoryPublic> {
  assertCanWriteMasterMenu(input.staff);
  const id = parseMenuIdParam(input.categoryIdParam, 'category id');

  try {
    const row = await input.organizationPrisma.category.update({
      where: { id },
      data: { isActive: input.isActive },
    });
    return toCategoryPublic(row);
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2025'
    ) {
      throw new MenuError('CATEGORY_NOT_FOUND', 404, 'Category not found');
    }
    throw error;
  }
}
