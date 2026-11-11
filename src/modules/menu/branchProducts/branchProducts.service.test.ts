import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';
import { BranchStatus } from '@prisma/client-organization';

import { AuthError } from '../../auth/errors';
import { BranchError } from '../../branches/errors';
import { MenuError } from '../errors';
import { getCustomerBranchMenu } from '../customer/getBranchMenu.service';
import { listAdminBranchProducts } from './listBranchProducts.service';
import { upsertAdminBranchProduct } from './upsertBranchProduct.service';

const BRANCH_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const OTHER_BRANCH = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const PRODUCT_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const CATEGORY_ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

function adminStaff() {
  return {
    userId: 'admin',
    roles: ['ADMIN'],
    assignedBranchIds: [],
    isOrganizationAdmin: true,
  };
}

function managerStaff(branchIds: string[]) {
  return {
    userId: 'manager',
    roles: ['MANAGER'],
    assignedBranchIds: branchIds,
    isOrganizationAdmin: false,
  };
}

function employeeStaff() {
  return {
    userId: 'employee',
    roles: ['EMPLOYEE'],
    assignedBranchIds: [BRANCH_ID],
    isOrganizationAdmin: false,
  };
}

const productRow = {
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
  sortOrder: 0,
  createdAt: new Date(),
  category: {
    id: CATEGORY_ID,
    code: 'HOT',
    nameEn: 'Hot',
    nameAr: '????',
    isActive: true,
    sortOrder: 0,
    createdAt: new Date(),
  },
};

describe('listAdminBranchProducts', () => {
  it('ADMIN lists products with offering state', async () => {
    const prisma = {
      branch: { findUnique: async () => ({ id: BRANCH_ID }) },
      product: { findMany: async () => [productRow] },
      branchProduct: {
        findMany: async () => [{ productId: PRODUCT_ID, isAvailable: true }],
      },
    } as unknown as OrganizationPrismaClient;

    const result = await listAdminBranchProducts({
      organizationPrisma: prisma,
      staff: adminStaff(),
      branchIdParam: BRANCH_ID,
    });
    assert.equal(result.items.length, 1);
    assert.equal(result.items[0]?.isOffered, true);
    assert.equal(result.items[0]?.isAvailable, true);
    assert.equal(result.items[0]?.product.price, '18.00');
  });

  it('MANAGER denied for unassigned branch', async () => {
    const prisma = {
      branch: { findUnique: async () => ({ id: OTHER_BRANCH }) },
    } as unknown as OrganizationPrismaClient;

    await assert.rejects(
      () =>
        listAdminBranchProducts({
          organizationPrisma: prisma,
          staff: managerStaff([BRANCH_ID]),
          branchIdParam: OTHER_BRANCH,
        }),
      (e: unknown) => e instanceof BranchError && e.code === 'BRANCH_FORBIDDEN',
    );
  });

  it('EMPLOYEE denied', async () => {
    await assert.rejects(
      () =>
        listAdminBranchProducts({
          organizationPrisma: {} as OrganizationPrismaClient,
          staff: employeeStaff(),
          branchIdParam: BRANCH_ID,
        }),
      (e: unknown) => e instanceof AuthError,
    );
  });
});

describe('upsertAdminBranchProduct', () => {
  it('offers product to branch', async () => {
    const prisma = {
      branch: { findUnique: async () => ({ id: BRANCH_ID }) },
      product: {
        findUnique: async () => productRow,
      },
      branchProduct: {
        findUnique: async () => null,
      },
      $transaction: async (fn: (tx: unknown) => Promise<unknown>) =>
        fn({
          branchProduct: {
            upsert: async () => ({
              id: 'bp-id',
              isAvailable: true,
              product: productRow,
            }),
          },
          branchProductStock: {
            upsert: async () => ({}),
          },
        }),
    } as unknown as OrganizationPrismaClient;

    const item = await upsertAdminBranchProduct({
      organizationPrisma: prisma,
      staff: adminStaff(),
      branchIdParam: BRANCH_ID,
      productIdParam: PRODUCT_ID,
      payload: { isOffered: true, isAvailable: true },
    });
    assert.equal(item.isOffered, true);
  });

  it('rejects offering inactive product', async () => {
    const prisma = {
      branch: { findUnique: async () => ({ id: BRANCH_ID }) },
      product: {
        findUnique: async () => ({ ...productRow, isActive: false }),
      },
      branchProduct: { findUnique: async () => null },
    } as unknown as OrganizationPrismaClient;

    await assert.rejects(
      () =>
        upsertAdminBranchProduct({
          organizationPrisma: prisma,
          staff: adminStaff(),
          branchIdParam: BRANCH_ID,
          productIdParam: PRODUCT_ID,
          payload: { isOffered: true, isAvailable: true },
        }),
      (e: unknown) => e instanceof MenuError && e.code === 'PRODUCT_INVALID_DATA',
    );
  });

  it('MANAGER can toggle availability only', async () => {
    const prisma = {
      branch: { findUnique: async () => ({ id: BRANCH_ID }) },
      product: {
        findUnique: async () => productRow,
      },
      branchProduct: {
        findUnique: async () => ({ branchId: BRANCH_ID, productId: PRODUCT_ID, isAvailable: true }),
      },
      $transaction: async (fn: (tx: unknown) => Promise<unknown>) =>
        fn({
          branchProduct: {
            update: async () => ({
              id: 'bp-id',
              isAvailable: false,
              product: productRow,
            }),
          },
          branchProductStock: {
            upsert: async () => ({}),
          },
        }),
    } as unknown as OrganizationPrismaClient;

    const item = await upsertAdminBranchProduct({
      organizationPrisma: prisma,
      staff: managerStaff([BRANCH_ID]),
      branchIdParam: BRANCH_ID,
      productIdParam: PRODUCT_ID,
      payload: { isOffered: true, isAvailable: false },
    });
    assert.equal(item.isAvailable, false);
    assert.equal(item.isOffered, true);
  });

  it('MANAGER cannot remove offering', async () => {
    const prisma = {
      branch: { findUnique: async () => ({ id: BRANCH_ID }) },
      product: { findUnique: async () => productRow },
      branchProduct: {
        findUnique: async () => ({ branchId: BRANCH_ID, productId: PRODUCT_ID }),
      },
    } as unknown as OrganizationPrismaClient;

    await assert.rejects(
      () =>
        upsertAdminBranchProduct({
          organizationPrisma: prisma,
          staff: managerStaff([BRANCH_ID]),
          branchIdParam: BRANCH_ID,
          productIdParam: PRODUCT_ID,
          payload: { isOffered: false, isAvailable: false },
        }),
      (e: unknown) => e instanceof MenuError && e.code === 'BRANCH_PRODUCT_FORBIDDEN',
    );
  });

  it('removes offering when isOffered false', async () => {
    let deleted = false;
    const prisma = {
      branch: { findUnique: async () => ({ id: BRANCH_ID }) },
      product: {
        findUnique: async () => productRow,
        findUniqueOrThrow: async () => productRow,
      },
      branchProduct: {
        findUnique: async () => ({ branchId: BRANCH_ID, productId: PRODUCT_ID }),
        delete: async () => {
          deleted = true;
        },
      },
    } as unknown as OrganizationPrismaClient;

    const item = await upsertAdminBranchProduct({
      organizationPrisma: prisma,
      staff: adminStaff(),
      branchIdParam: BRANCH_ID,
      productIdParam: PRODUCT_ID,
      payload: { isOffered: false, isAvailable: false },
    });
    assert.equal(deleted, true);
    assert.equal(item.isOffered, false);
  });
});

describe('getCustomerBranchMenu', () => {
  it('returns grouped menu for active branch', async () => {
    const prisma = {
      branch: {
        findFirst: async (args: { where: { status: BranchStatus } }) => {
          assert.equal(args.where.status, BranchStatus.ACTIVE);
          return { id: BRANCH_ID, code: 'B1', nameEn: 'Branch', nameAr: '???' };
        },
      },
      branchProduct: {
        count: async () => 1,
        findMany: async () => [
          {
            isAvailable: true,
            stock: { quantity: 5 },
            product: productRow,
          },
        ],
      },
    } as unknown as OrganizationPrismaClient;

    const menu = await getCustomerBranchMenu({
      organizationPrisma: prisma,
      branchIdParam: BRANCH_ID,
    });
    assert.equal(menu.products.length, 1);
    assert.equal(menu.products[0]?.price, '18.00');
    assert.equal(menu.products[0]?.isInStock, true);
    assert.equal(menu.pagination.total, 1);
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

  it('filters use prisma where for availability and master active flags', async () => {
    const prisma = {
      branch: {
        findFirst: async () => ({ id: BRANCH_ID, code: 'B1', nameEn: 'B', nameAr: 'B' }),
      },
      branchProduct: {
        count: async () => 0,
        findMany: async (args: { where: Record<string, unknown> }) => {
          assert.equal(args.where.branchId, BRANCH_ID);
          const productWhere = args.where.product as { isActive?: boolean };
          assert.equal(productWhere.isActive, true);
          return [];
        },
      },
    } as unknown as OrganizationPrismaClient;

    const menu = await getCustomerBranchMenu({
      organizationPrisma: prisma,
      branchIdParam: BRANCH_ID,
    });
    assert.deepEqual(menu.products, []);
    assert.equal(menu.pagination.total, 0);
  });
});
