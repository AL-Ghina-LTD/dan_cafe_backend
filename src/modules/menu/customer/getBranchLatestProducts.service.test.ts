import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';
import { BranchStatus } from '@prisma/client-organization';

import { BranchError } from '../../branches/errors';
import { getCustomerBranchLatestProducts } from './getBranchLatestProducts.service';

const BRANCH_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const OTHER_BRANCH = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

type OfferingRow = {
  branchId: string;
  isAvailable: boolean;
  stockQuantity: number;
  product: {
    id: string;
    code: string;
    nameEn: string;
    nameAr: string;
    descriptionEn: string | null;
    descriptionAr: string | null;
    imageUrl: string | null;
    price: { toFixed: (n: number) => string };
    sortOrder: number;
    createdAt: Date;
    isActive: boolean;
    category: {
      id: string;
      code: string;
      nameEn: string;
      nameAr: string;
      sortOrder: number;
      createdAt: Date;
      isActive: boolean;
    };
  };
};

function buildMock(offerings: OfferingRow[], branchActive = true) {
  return {
    branch: {
      findFirst: async ({
        where,
      }: {
        where: { id: string; status: BranchStatus };
      }) => {
        if (!branchActive || where.id !== BRANCH_ID) return null;
        return { id: BRANCH_ID };
      },
    },
    branchProduct: {
      findMany: async (args: {
        where: {
          branchId: string;
          isAvailable?: boolean;
          product?: { isActive?: boolean; category?: { isActive?: boolean } };
        };
        orderBy?: unknown;
        take?: number;
      }) => {
        assert.equal(args.take, 5);
        let rows = offerings.filter((o) => o.branchId === args.where.branchId);
        if (args.where.isAvailable === true) {
          rows = rows.filter((o) => o.isAvailable);
        }
        if (args.where.product?.isActive === true) {
          rows = rows.filter((o) => o.product.isActive);
        }
        if (args.where.product?.category?.isActive === true) {
          rows = rows.filter((o) => o.product.category.isActive);
        }
        rows = [...rows]
          .sort(
            (a, b) => b.product.createdAt.getTime() - a.product.createdAt.getTime(),
          )
          .slice(0, args.take ?? rows.length);
        return rows.map((row) => ({
          branchId: row.branchId,
          isAvailable: row.isAvailable,
          stock: { quantity: row.stockQuantity },
          product: row.product,
        }));
      },
    },
  } as unknown as OrganizationPrismaClient;
}

function product(
  id: string,
  createdAt: Date,
  overrides: Partial<OfferingRow> = {},
): OfferingRow {
  return {
    branchId: BRANCH_ID,
    isAvailable: true,
    stockQuantity: 10,
    product: {
      id,
      code: id.slice(0, 4),
      nameEn: `Product ${id}`,
      nameAr: `???? ${id}`,
      descriptionEn: null,
      descriptionAr: null,
      imageUrl: null,
      price: { toFixed: () => '10.00' },
      sortOrder: 0,
      createdAt,
      isActive: true,
      category: {
        id: 'cat-1',
        code: 'CAT',
        nameEn: 'Cat',
        nameAr: '???',
        sortOrder: 0,
        createdAt: new Date(),
        isActive: true,
      },
    },
    ...overrides,
  };
}

describe('getCustomerBranchLatestProducts', () => {
  it('returns newest products first up to 5', async () => {
    const offerings = [
      product('p1', new Date('2026-01-01')),
      product('p2', new Date('2026-01-05')),
      product('p3', new Date('2026-01-03')),
      product('p4', new Date('2026-01-07')),
      product('p5', new Date('2026-01-06')),
      product('p6', new Date('2026-01-08')),
    ];
    const prisma = buildMock(offerings);
    const result = await getCustomerBranchLatestProducts({
      organizationPrisma: prisma,
      branchIdParam: BRANCH_ID,
    });
    assert.equal(result.products.length, 5);
    assert.deepEqual(
      result.products.map((p) => p.id),
      ['p6', 'p4', 'p5', 'p2', 'p3'],
    );
  });

  it('scopes to selected branch only', async () => {
    const offerings = [
      product('p1', new Date('2026-01-02')),
      product('p2', new Date('2026-01-09'), { branchId: OTHER_BRANCH }),
    ];
    const prisma = buildMock(offerings);
    const result = await getCustomerBranchLatestProducts({
      organizationPrisma: prisma,
      branchIdParam: BRANCH_ID,
    });
    assert.equal(result.products.length, 1);
    assert.equal(result.products[0]?.id, 'p1');
  });

  it('excludes inactive product and unavailable offering', async () => {
    const offerings = [
      product('active', new Date('2026-01-02')),
      product('inactive', new Date('2026-01-10'), {
        product: {
          ...product('inactive', new Date()).product,
          isActive: false,
        },
      }),
      product('unavail', new Date('2026-01-11'), { isAvailable: false }),
    ];
    const prisma = buildMock(offerings);
    const result = await getCustomerBranchLatestProducts({
      organizationPrisma: prisma,
      branchIdParam: BRANCH_ID,
    });
    assert.equal(result.products.length, 1);
    assert.equal(result.products[0]?.id, 'active');
  });

  it('reflects stock in isInStock', async () => {
    const offerings = [
      product('in-stock', new Date('2026-01-02'), { stockQuantity: 3 }),
      product('oos', new Date('2026-01-03'), { stockQuantity: 0 }),
    ];
    const prisma = buildMock(offerings);
    const result = await getCustomerBranchLatestProducts({
      organizationPrisma: prisma,
      branchIdParam: BRANCH_ID,
    });
    const inStock = result.products.find((p) => p.id === 'in-stock');
    const oos = result.products.find((p) => p.id === 'oos');
    assert.equal(inStock?.isInStock, true);
    assert.equal(oos?.isInStock, false);
    assert.equal(oos?.isAvailable, true);
  });

  it('404 for missing branch', async () => {
    const prisma = buildMock([], false);
    await assert.rejects(
      () =>
        getCustomerBranchLatestProducts({
          organizationPrisma: prisma,
          branchIdParam: BRANCH_ID,
        }),
      (e: unknown) => e instanceof BranchError && e.code === 'BRANCH_NOT_FOUND',
    );
  });
});
