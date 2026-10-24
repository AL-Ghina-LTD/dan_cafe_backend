import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';
import { Prisma } from '@prisma/client-organization';

import { AuthError } from '../auth/errors';
import type { StaffAuthorizationContext } from '../../middleware/authorization/loadStaffAuthorization';
import { MenuError } from './errors';
import { parseMoneyString } from './money';
import {
  createCategory,
  listAdminCategories,
  patchCategoryStatus,
  updateCategory,
} from './categories/categoryServices';
import {
  createProduct,
  listAdminProducts,
  updateProduct,
} from './products/productServices';

const CATEGORY_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const PRODUCT_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

function adminStaff(): StaffAuthorizationContext {
  return {
    userId: 'admin',
    roles: ['ADMIN'],
    assignedBranchIds: [],
    isOrganizationAdmin: true,
  };
}

function managerStaff(): StaffAuthorizationContext {
  return {
    userId: 'manager',
    roles: ['MANAGER'],
    assignedBranchIds: ['branch-1'],
    isOrganizationAdmin: false,
  };
}

function employeeStaff(): StaffAuthorizationContext {
  return {
    userId: 'employee',
    roles: ['EMPLOYEE'],
    assignedBranchIds: ['branch-1'],
    isOrganizationAdmin: false,
  };
}

describe('parseMoneyString', () => {
  it('normalizes to 2 decimal places', () => {
    assert.equal(parseMoneyString('18'), '18.00');
    assert.equal(parseMoneyString('18.5'), '18.50');
    assert.equal(parseMoneyString(19.9), '19.90');
  });

  it('rejects invalid price', () => {
    assert.throws(() => parseMoneyString('-1'), (e: unknown) => e instanceof MenuError);
    assert.throws(() => parseMoneyString('abc'), (e: unknown) => e instanceof MenuError);
  });
});

describe('categories admin', () => {
  it('ADMIN lists active and inactive categories', async () => {
    const prisma = {
      category: {
        findMany: async (args: { where: Record<string, unknown> }) => {
          assert.deepEqual(args.where, {});
          return [
            {
              id: CATEGORY_ID,
              code: 'COFFEE',
              nameEn: 'Coffee',
              nameAr: '????',
              descriptionEn: null,
              descriptionAr: null,
              imageUrl: null,
              sortOrder: 0,
              isActive: true,
            },
            {
              id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
              code: 'OLD',
              nameEn: 'Old',
              nameAr: '????',
              descriptionEn: null,
              descriptionAr: null,
              imageUrl: null,
              sortOrder: 1,
              isActive: false,
            },
          ];
        },
      },
    } as unknown as OrganizationPrismaClient;

    const result = await listAdminCategories({
      organizationPrisma: prisma,
      staff: adminStaff(),
    });
    assert.equal(result.categories.length, 2);
  });

  it('MANAGER can read categories', async () => {
    const prisma = {
      category: { findMany: async () => [] },
    } as unknown as OrganizationPrismaClient;
    await listAdminCategories({ organizationPrisma: prisma, staff: managerStaff() });
  });

  it('MANAGER cannot create category', async () => {
    const prisma = {} as OrganizationPrismaClient;
    await assert.rejects(
      () =>
        createCategory({
          organizationPrisma: prisma,
          staff: managerStaff(),
          payload: {
            code: 'X',
            nameEn: 'X',
            nameAr: 'X',
            descriptionEn: null,
            descriptionAr: null,
            imageUrl: null,
            sortOrder: 0,
            isActive: true,
          },
        }),
      (e: unknown) => e instanceof AuthError && e.code === 'AUTH_FORBIDDEN',
    );
  });

  it('EMPLOYEE denied read', async () => {
    await assert.rejects(
      () =>
        listAdminCategories({
          organizationPrisma: {} as OrganizationPrismaClient,
          staff: employeeStaff(),
        }),
      (e: unknown) => e instanceof AuthError,
    );
  });

  it('duplicate category code maps to conflict', async () => {
    const prisma = {
      category: {
        create: async () => {
          throw new Prisma.PrismaClientKnownRequestError('Unique', {
            code: 'P2002',
            clientVersion: 'test',
          });
        },
      },
    } as unknown as OrganizationPrismaClient;

    await assert.rejects(
      () =>
        createCategory({
          organizationPrisma: prisma,
          staff: adminStaff(),
          payload: {
            code: 'DUP',
            nameEn: 'A',
            nameAr: 'B',
            descriptionEn: null,
            descriptionAr: null,
            imageUrl: null,
            sortOrder: 0,
            isActive: true,
          },
        }),
      (e: unknown) =>
        e instanceof MenuError && e.code === 'CATEGORY_CODE_ALREADY_EXISTS',
    );
  });

  it('inactive category retained on status patch', async () => {
    const prisma = {
      category: {
        update: async () => ({
          id: CATEGORY_ID,
          code: 'COFFEE',
          nameEn: 'Coffee',
          nameAr: '????',
          descriptionEn: null,
          descriptionAr: null,
          imageUrl: null,
          sortOrder: 0,
          isActive: false,
        }),
      },
    } as unknown as OrganizationPrismaClient;

    const category = await patchCategoryStatus({
      organizationPrisma: prisma,
      staff: adminStaff(),
      categoryIdParam: CATEGORY_ID,
      isActive: false,
    });
    assert.equal(category.isActive, false);
  });

  it('ADMIN can update category', async () => {
    const prisma = {
      category: {
        update: async () => ({
          id: CATEGORY_ID,
          code: 'COFFEE',
          nameEn: 'Updated',
          nameAr: 'U',
          descriptionEn: null,
          descriptionAr: null,
          imageUrl: null,
          sortOrder: 0,
          isActive: true,
        }),
      },
    } as unknown as OrganizationPrismaClient;

    const category = await updateCategory({
      organizationPrisma: prisma,
      staff: adminStaff(),
      categoryIdParam: CATEGORY_ID,
      payload: { nameEn: 'Updated' },
    });
    assert.equal(category.nameEn, 'Updated');
  });
});

describe('products admin', () => {
  const categoryRow = {
    id: CATEGORY_ID,
    code: 'HOT',
    nameEn: 'Hot',
    nameAr: '????',
  };

  it('ADMIN creates product under active category', async () => {
    const prisma = {
      category: {
        findUnique: async () => ({ id: CATEGORY_ID, isActive: true }),
      },
      product: {
        create: async () => ({
          id: PRODUCT_ID,
          categoryId: CATEGORY_ID,
          code: 'LATTE',
          nameEn: 'Latte',
          nameAr: '?????',
          descriptionEn: null,
          descriptionAr: null,
          imageUrl: null,
          price: { toFixed: () => '18.00' },
          isActive: true,
          isCupRewardEligible: false,
          sortOrder: 0,
          category: categoryRow,
        }),
      },
    } as unknown as OrganizationPrismaClient;

    const product = await createProduct({
      organizationPrisma: prisma,
      staff: adminStaff(),
      payload: {
        categoryId: CATEGORY_ID,
        code: 'LATTE',
        nameEn: 'Latte',
        nameAr: '?????',
        descriptionEn: null,
        descriptionAr: null,
        imageUrl: null,
        price: '18.00',
        sortOrder: 0,
        isActive: true,
        isCupRewardEligible: false,
      },
    });
    assert.equal(product.price, '18.00');
    assert.equal(product.category.code, 'HOT');
  });

  it('rejects missing category', async () => {
    const prisma = {
      category: { findUnique: async () => null },
    } as unknown as OrganizationPrismaClient;

    await assert.rejects(
      () =>
        createProduct({
          organizationPrisma: prisma,
          staff: adminStaff(),
          payload: {
            categoryId: CATEGORY_ID,
            code: 'LATTE',
            nameEn: 'Latte',
            nameAr: '?????',
            descriptionEn: null,
            descriptionAr: null,
            imageUrl: null,
            price: '18.00',
            sortOrder: 0,
            isActive: true,
            isCupRewardEligible: false,
          },
        }),
      (e: unknown) => e instanceof MenuError && e.code === 'PRODUCT_CATEGORY_NOT_FOUND',
    );
  });

  it('rejects inactive category for new product', async () => {
    const prisma = {
      category: { findUnique: async () => ({ id: CATEGORY_ID, isActive: false }) },
    } as unknown as OrganizationPrismaClient;

    await assert.rejects(
      () =>
        createProduct({
          organizationPrisma: prisma,
          staff: adminStaff(),
          payload: {
            categoryId: CATEGORY_ID,
            code: 'LATTE',
            nameEn: 'Latte',
            nameAr: '?????',
            descriptionEn: null,
            descriptionAr: null,
            imageUrl: null,
            price: '18.00',
            sortOrder: 0,
            isActive: true,
            isCupRewardEligible: false,
          },
        }),
      (e: unknown) => e instanceof MenuError && e.code === 'PRODUCT_INVALID_DATA',
    );
  });

  it('list supports filters and search', async () => {
    const prisma = {
      product: {
        findMany: async (args: { where: Record<string, unknown> }) => {
          assert.equal(args.where.categoryId, CATEGORY_ID);
          assert.equal(args.where.isActive, true);
          assert.ok(args.where.OR);
          return [];
        },
      },
    } as unknown as OrganizationPrismaClient;

    await listAdminProducts({
      organizationPrisma: prisma,
      staff: adminStaff(),
      filters: { categoryId: CATEGORY_ID, isActive: true, search: 'latte' },
    });
  });

  it('MANAGER cannot update product', async () => {
    await assert.rejects(
      () =>
        updateProduct({
          organizationPrisma: {} as OrganizationPrismaClient,
          staff: managerStaff(),
          productIdParam: PRODUCT_ID,
          payload: { nameEn: 'X' },
        }),
      (e: unknown) => e instanceof AuthError,
    );
  });
});
