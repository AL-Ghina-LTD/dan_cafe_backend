import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';
import { BranchStatus } from '@prisma/client-organization';

import { BranchError } from '../../branches/errors';
import { getCustomerBranchMenu } from './getBranchMenu.service';
import { getCustomerBranchMenuCategories } from './getBranchMenuCategories.service';

const BRANCH_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_BRANCH_ID = '22222222-2222-4222-8222-222222222222';
const CATEGORY_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const PRODUCT_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

const productRow = {
  id: PRODUCT_ID,
  code: 'LATTE',
  nameEn: 'Latte',
  nameAr: 'لاتيه',
  descriptionEn: null,
  descriptionAr: null,
  imageUrl: null,
  price: { toFixed: () => '18.00' },
  sortOrder: 0,
  createdAt: new Date('2024-01-01T00:00:00.000Z'),
  category: {
    id: CATEGORY_ID,
    code: 'COFFEE',
    nameEn: 'Coffee',
    nameAr: 'قهوة',
    sortOrder: 0,
    createdAt: new Date('2024-01-01T00:00:00.000Z'),
  },
};

function offering(overrides: Record<string, unknown> = {}) {
  return {
    isAvailable: true,
    stock: { quantity: 5 },
    product: productRow,
    ...overrides,
  };
}

function activeBranchPrisma(handlers: {
  count?: (args: { where: Record<string, unknown> }) => Promise<number>;
  findMany?: (args: Record<string, unknown>) => Promise<unknown[]>;
  categoryFindMany?: (args: Record<string, unknown>) => Promise<unknown[]>;
}) {
  return {
    branch: {
      findFirst: async (args: { where: { status: BranchStatus } }) => {
        assert.equal(args.where.status, BranchStatus.ACTIVE);
        return { id: BRANCH_ID, code: 'B1', nameEn: 'Branch', nameAr: 'فرع' };
      },
    },
    branchProduct: {
      count: handlers.count ?? (async () => 1),
      findMany: handlers.findMany ?? (async () => [offering()]),
    },
    category: {
      findMany: handlers.categoryFindMany ?? (async () => []),
    },
  } as unknown as OrganizationPrismaClient;
}

describe('getCustomerBranchMenu pagination and filters', () => {
  it('default pagination uses page 1 and limit 20', async () => {
    let captured: Record<string, unknown> | undefined;
    const prisma = activeBranchPrisma({
      count: async () => 75,
      findMany: async (args) => {
        captured = args;
        return [offering()];
      },
    });

    const menu = await getCustomerBranchMenu({
      organizationPrisma: prisma,
      branchIdParam: BRANCH_ID,
    });

    assert.equal(menu.pagination.page, 1);
    assert.equal(menu.pagination.limit, 20);
    assert.equal(menu.pagination.total, 75);
    assert.equal(menu.pagination.totalPages, 4);
    assert.equal(menu.pagination.hasNextPage, true);
    assert.equal(captured?.skip, 0);
    assert.equal(captured?.take, 20);
  });

  it('custom page and limit', async () => {
    let captured: Record<string, unknown> | undefined;
    const prisma = activeBranchPrisma({
      count: async () => 40,
      findMany: async (args) => {
        captured = args;
        return [];
      },
    });

    const menu = await getCustomerBranchMenu({
      organizationPrisma: prisma,
      branchIdParam: BRANCH_ID,
      page: 2,
      limit: 15,
    });

    assert.equal(menu.pagination.page, 2);
    assert.equal(menu.pagination.limit, 15);
    assert.equal(captured?.skip, 15);
    assert.equal(captured?.take, 15);
    assert.equal(menu.pagination.hasNextPage, true);
  });

  it('maximum limit validation is enforced at route layer; service caps at 50', async () => {
    let captured: Record<string, unknown> | undefined;
    const prisma = activeBranchPrisma({
      findMany: async (args) => {
        captured = args;
        return [];
      },
    });

    await getCustomerBranchMenu({
      organizationPrisma: prisma,
      branchIdParam: BRANCH_ID,
      limit: 999,
    });

    assert.equal(captured?.take, 50);
  });

  it('English search applies prisma contains filter', async () => {
    let capturedWhere: Record<string, unknown> | undefined;
    const prisma = activeBranchPrisma({
      count: async (args) => {
        capturedWhere = args.where;
        return 1;
      },
    });

    await getCustomerBranchMenu({
      organizationPrisma: prisma,
      branchIdParam: BRANCH_ID,
      search: '  Latte  ',
    });

    const productWhere = (capturedWhere?.product ?? {}) as {
      OR?: { nameEn?: { contains: string } }[];
    };
    assert.equal(productWhere.OR?.[0]?.nameEn?.contains, 'Latte');
  });

  it('Arabic search applies prisma contains filter', async () => {
    let capturedWhere: Record<string, unknown> | undefined;
    const prisma = activeBranchPrisma({
      count: async (args) => {
        capturedWhere = args.where;
        return 1;
      },
    });

    await getCustomerBranchMenu({
      organizationPrisma: prisma,
      branchIdParam: BRANCH_ID,
      search: 'لاتيه',
    });

    const productWhere = (capturedWhere?.product ?? {}) as {
      OR?: { nameAr?: { contains: string } }[];
    };
    assert.equal(productWhere.OR?.[1]?.nameAr?.contains, 'لاتيه');
  });

  it('category filtering adds categoryId to product where', async () => {
    let capturedWhere: Record<string, unknown> | undefined;
    const prisma = activeBranchPrisma({
      count: async (args) => {
        capturedWhere = args.where;
        return 0;
      },
      findMany: async () => [],
    });

    const menu = await getCustomerBranchMenu({
      organizationPrisma: prisma,
      branchIdParam: BRANCH_ID,
      categoryId: CATEGORY_ID,
    });

    const productWhere = (capturedWhere?.product ?? {}) as { categoryId?: string };
    assert.equal(productWhere.categoryId, CATEGORY_ID);
    assert.deepEqual(menu.products, []);
  });

  it('combined search and category filters', async () => {
    let capturedWhere: Record<string, unknown> | undefined;
    const prisma = activeBranchPrisma({
      count: async (args) => {
        capturedWhere = args.where;
        return 0;
      },
    });

    await getCustomerBranchMenu({
      organizationPrisma: prisma,
      branchIdParam: BRANCH_ID,
      categoryId: CATEGORY_ID,
      search: 'coffee',
    });

    const productWhere = (capturedWhere?.product ?? {}) as {
      categoryId?: string;
      OR?: unknown[];
    };
    assert.equal(productWhere.categoryId, CATEGORY_ID);
    assert.equal(productWhere.OR?.length, 2);
  });

  it('branch isolation uses branchId in where', async () => {
    let capturedWhere: Record<string, unknown> | undefined;
    const prisma = activeBranchPrisma({
      count: async (args) => {
        capturedWhere = args.where;
        return 0;
      },
    });

    await getCustomerBranchMenu({
      organizationPrisma: prisma,
      branchIdParam: BRANCH_ID,
    });

    assert.equal(capturedWhere?.branchId, BRANCH_ID);
    assert.notEqual(capturedWhere?.branchId, OTHER_BRANCH_ID);
  });

  it('inactive branch returns not found', async () => {
    const prisma = {
      branch: { findFirst: async () => null },
    } as unknown as OrganizationPrismaClient;

    await assert.rejects(
      () =>
        getCustomerBranchMenu({
          organizationPrisma: prisma,
          branchIdParam: BRANCH_ID,
        }),
      (e: unknown) => e instanceof BranchError && e.code === 'BRANCH_NOT_FOUND',
    );
  });

  it('availability and master active flags remain in prisma where', async () => {
    let capturedWhere: Record<string, unknown> | undefined;
    const prisma = activeBranchPrisma({
      count: async (args) => {
        capturedWhere = args.where;
        return 0;
      },
    });

    await getCustomerBranchMenu({
      organizationPrisma: prisma,
      branchIdParam: BRANCH_ID,
    });

    assert.equal(capturedWhere?.branchId, BRANCH_ID);
    const productWhere = capturedWhere?.product as {
      isActive?: boolean;
      category?: { isActive?: boolean };
    };
    assert.equal(productWhere.isActive, true);
    assert.equal(productWhere.category?.isActive, true);
  });

  it('empty results return zero pagination pages', async () => {
    const prisma = activeBranchPrisma({
      count: async () => 0,
      findMany: async () => [],
    });

    const menu = await getCustomerBranchMenu({
      organizationPrisma: prisma,
      branchIdParam: BRANCH_ID,
    });

    assert.deepEqual(menu.products, []);
    assert.equal(menu.pagination.total, 0);
    assert.equal(menu.pagination.totalPages, 0);
    assert.equal(menu.pagination.hasNextPage, false);
  });

  it('stable ordering includes product id tie-breaker', async () => {
    let captured: Record<string, unknown> | undefined;
    const prisma = activeBranchPrisma({
      findMany: async (args) => {
        captured = args;
        return [];
      },
    });

    await getCustomerBranchMenu({
      organizationPrisma: prisma,
      branchIdParam: BRANCH_ID,
    });

    const orderBy = captured?.orderBy as { product?: { id?: string } }[];
    assert.equal(orderBy.at(-1)?.product?.id, 'asc');
  });

  it('maps branch isAvailable to isInStock alias', async () => {
    const prisma = activeBranchPrisma({
      findMany: async () => [offering({ isAvailable: false })],
    });

    const menu = await getCustomerBranchMenu({
      organizationPrisma: prisma,
      branchIdParam: BRANCH_ID,
    });

    assert.equal(menu.products[0]?.isAvailable, false);
    assert.equal(menu.products[0]?.isInStock, false);
    assert.equal(menu.products[0]?.price, '18.00');
  });

  it('pagination metadata accuracy on last page', async () => {
    const prisma = activeBranchPrisma({
      count: async () => 21,
      findMany: async () => [offering()],
    });

    const menu = await getCustomerBranchMenu({
      organizationPrisma: prisma,
      branchIdParam: BRANCH_ID,
      page: 2,
      limit: 20,
    });

    assert.equal(menu.pagination.totalPages, 2);
    assert.equal(menu.pagination.hasNextPage, false);
  });
});

describe('getCustomerBranchMenuCategories', () => {
  it('returns active branch categories with offerings', async () => {
    const prisma = activeBranchPrisma({
      categoryFindMany: async (args: Record<string, unknown>) => {
        const where = args.where as Record<string, unknown>;
        const products = where.products as { some: Record<string, unknown> };
        const branchProducts = (products.some.branchProducts as { some: Record<string, unknown> })
          .some;
        assert.equal(branchProducts.branchId, BRANCH_ID);
        return [
          {
            id: CATEGORY_ID,
            code: 'COFFEE',
            nameEn: 'Coffee',
            nameAr: 'قهوة',
            imageUrl: null,
            sortOrder: 0,
          },
        ];
      },
    });

    const result = await getCustomerBranchMenuCategories({
      organizationPrisma: prisma,
      branchIdParam: BRANCH_ID,
    });

    assert.equal(result.categories.length, 1);
    assert.equal(result.categories[0]?.id, CATEGORY_ID);
  });
});
