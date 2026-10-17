import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';

import { StockError } from './errors';
import { listAdminBranchStock } from './listBranchStock.service';
import { setAdminBranchProductStock } from './setBranchProductStock.service';

const BRANCH_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const OTHER_BRANCH = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const PRODUCT_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const BRANCH_PRODUCT_ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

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

function employeeStaff(branchIds: string[]) {
  return {
    userId: 'employee',
    roles: ['EMPLOYEE'],
    assignedBranchIds: branchIds,
    isOrganizationAdmin: false,
  };
}

describe('listAdminBranchStock', () => {
  it('ADMIN lists stock for branch', async () => {
    const prisma = {
      branch: { findUnique: async () => ({ id: BRANCH_ID }) },
      branchProduct: {
        findMany: async () => [
          {
            productId: PRODUCT_ID,
            isAvailable: true,
            product: {
              code: 'LATTE',
              nameEn: 'Latte',
              nameAr: 'Latte',
              isActive: true,
            },
            stock: { quantity: 12 },
          },
        ],
      },
    } as unknown as OrganizationPrismaClient;

    const result = await listAdminBranchStock({
      organizationPrisma: prisma,
      staff: adminStaff(),
      branchIdParam: BRANCH_ID,
    });
    assert.equal(result.items[0]?.quantity, 12);
  });

  it('MANAGER denied for unassigned branch', async () => {
    const prisma = {
      branch: { findUnique: async () => ({ id: OTHER_BRANCH }) },
    } as unknown as OrganizationPrismaClient;

    await assert.rejects(
      () =>
        listAdminBranchStock({
          organizationPrisma: prisma,
          staff: managerStaff([BRANCH_ID]),
          branchIdParam: OTHER_BRANCH,
        }),
      (error: unknown) => error instanceof StockError && error.code === 'STOCK_FORBIDDEN',
    );
  });

  it('EMPLOYEE can read assigned branch stock', async () => {
    const prisma = {
      branch: { findUnique: async () => ({ id: BRANCH_ID }) },
      branchProduct: { findMany: async () => [] },
    } as unknown as OrganizationPrismaClient;

    const result = await listAdminBranchStock({
      organizationPrisma: prisma,
      staff: employeeStaff([BRANCH_ID]),
      branchIdParam: BRANCH_ID,
    });
    assert.equal(result.branchId, BRANCH_ID);
  });
});

describe('setAdminBranchProductStock', () => {
  it('ADMIN sets absolute quantity', async () => {
    let saved = 0;
    const prisma = {
      branch: { findUnique: async () => ({ id: BRANCH_ID }) },
      product: { findUnique: async () => ({ id: PRODUCT_ID }) },
      branchProduct: {
        findUnique: async () => ({ id: BRANCH_PRODUCT_ID }),
      },
      $transaction: async (fn: (tx: unknown) => Promise<unknown>) =>
        fn({
          branchProductStock: {
            upsert: async () => ({ quantity: 0 }),
            update: async (args: { data: { quantity: number } }) => {
              saved = args.data.quantity;
              return { quantity: saved };
            },
          },
        }),
    } as unknown as OrganizationPrismaClient;

    const result = await setAdminBranchProductStock({
      organizationPrisma: prisma,
      staff: adminStaff(),
      branchIdParam: BRANCH_ID,
      productIdParam: PRODUCT_ID,
      quantity: 25,
    });
    assert.equal(result.quantity, 25);
  });

  it('MANAGER can update assigned branch', async () => {
    const prisma = {
      branch: { findUnique: async () => ({ id: BRANCH_ID }) },
      product: { findUnique: async () => ({ id: PRODUCT_ID }) },
      branchProduct: { findUnique: async () => ({ id: BRANCH_PRODUCT_ID }) },
      $transaction: async (fn: (tx: unknown) => Promise<unknown>) =>
        fn({
          branchProductStock: {
            upsert: async () => ({}),
            update: async () => ({ quantity: 3 }),
          },
        }),
    } as unknown as OrganizationPrismaClient;

    const result = await setAdminBranchProductStock({
      organizationPrisma: prisma,
      staff: managerStaff([BRANCH_ID]),
      branchIdParam: BRANCH_ID,
      productIdParam: PRODUCT_ID,
      quantity: 3,
    });
    assert.equal(result.quantity, 3);
  });

  it('EMPLOYEE cannot update stock', async () => {
    const prisma = {} as OrganizationPrismaClient;
    await assert.rejects(
      () =>
        setAdminBranchProductStock({
          organizationPrisma: prisma,
          staff: employeeStaff([BRANCH_ID]),
          branchIdParam: BRANCH_ID,
          productIdParam: PRODUCT_ID,
          quantity: 1,
        }),
      (error: unknown) => error instanceof StockError && error.code === 'STOCK_FORBIDDEN',
    );
  });

  it('rejects product not offered at branch', async () => {
    const prisma = {
      branch: { findUnique: async () => ({ id: BRANCH_ID }) },
      product: { findUnique: async () => ({ id: PRODUCT_ID }) },
      branchProduct: { findUnique: async () => null },
    } as unknown as OrganizationPrismaClient;

    await assert.rejects(
      () =>
        setAdminBranchProductStock({
          organizationPrisma: prisma,
          staff: adminStaff(),
          branchIdParam: BRANCH_ID,
          productIdParam: PRODUCT_ID,
          quantity: 1,
        }),
      (error: unknown) => error instanceof StockError && error.code === 'STOCK_PRODUCT_NOT_OFFERED',
    );
  });

  it('rejects negative quantity', async () => {
    const prisma = {
      branch: { findUnique: async () => ({ id: BRANCH_ID }) },
      product: { findUnique: async () => ({ id: PRODUCT_ID }) },
      branchProduct: { findUnique: async () => ({ id: BRANCH_PRODUCT_ID }) },
    } as unknown as OrganizationPrismaClient;

    await assert.rejects(
      () =>
        setAdminBranchProductStock({
          organizationPrisma: prisma,
          staff: adminStaff(),
          branchIdParam: BRANCH_ID,
          productIdParam: PRODUCT_ID,
          quantity: -1,
        }),
      (error: unknown) => error instanceof StockError && error.code === 'STOCK_INVALID_QUANTITY',
    );
  });
});
