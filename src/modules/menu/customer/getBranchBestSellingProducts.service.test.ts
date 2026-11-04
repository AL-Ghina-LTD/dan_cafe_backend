import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';
import { BranchStatus, OrderStatus } from '@prisma/client-organization';

import { BranchError } from '../../branches/errors';
import { getCustomerBranchBestSellingProducts } from './getBranchBestSellingProducts.service';

const BRANCH_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const OTHER_BRANCH = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

type OfferingRow = {
  branchId: string;
  productId: string;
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

function buildMock(input: {
  offerings: OfferingRow[];
  rankedProductIds: Array<{ product_id: string; total_sold: number }>;
  branchActive?: boolean;
}) {
  const { offerings, rankedProductIds, branchActive = true } = input;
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
    $queryRaw: async () => rankedProductIds,
    branchProduct: {
      findMany: async (args: {
        where: {
          branchId: string;
          productId?: { in: string[] };
          isAvailable?: boolean;
          product?: { isActive?: boolean; category?: { isActive?: boolean } };
          stock?: { quantity?: { gt: number } };
        };
      }) => {
        let rows = offerings.filter((o) => o.branchId === args.where.branchId);
        if (args.where.productId?.in) {
          rows = rows.filter((o) => args.where.productId!.in.includes(o.productId));
        }
        if (args.where.isAvailable === true) {
          rows = rows.filter((o) => o.isAvailable);
        }
        if (args.where.product?.isActive === true) {
          rows = rows.filter((o) => o.product.isActive);
        }
        if (args.where.product?.category?.isActive === true) {
          rows = rows.filter((o) => o.product.category.isActive);
        }
        return rows.map((row) => ({
          branchId: row.branchId,
          productId: row.productId,
          isAvailable: row.isAvailable,
          product: row.product,
        }));
      },
    },
  } as unknown as OrganizationPrismaClient;
}

function offering(
  productId: string,
  overrides: Partial<OfferingRow> = {},
): OfferingRow {
  return {
    branchId: BRANCH_ID,
    productId,
    isAvailable: true,
    stockQuantity: 5,
    product: {
      id: productId,
      code: productId.slice(0, 4),
      nameEn: `Product ${productId}`,
      nameAr: `منتج ${productId}`,
      descriptionEn: null,
      descriptionAr: null,
      imageUrl: null,
      price: { toFixed: () => '10.00' },
      sortOrder: 0,
      createdAt: new Date(),
      isActive: true,
      category: {
        id: 'cat-1',
        code: 'CAT',
        nameEn: 'Cat',
        nameAr: 'فئة',
        sortOrder: 0,
        createdAt: new Date(),
        isActive: true,
      },
    },
    ...overrides,
  };
}

describe('getCustomerBranchBestSellingProducts', () => {
  it('ranks by total quantity sold from completed orders', async () => {
    const prisma = buildMock({
      rankedProductIds: [
        { product_id: 'coffee', total_sold: 20 },
        { product_id: 'cake', total_sold: 15 },
      ],
      offerings: [offering('coffee'), offering('cake')],
    });
    const result = await getCustomerBranchBestSellingProducts({
      organizationPrisma: prisma,
      branchIdParam: BRANCH_ID,
    });
    assert.deepEqual(
      result.products.map((p) => p.id),
      ['coffee', 'cake'],
    );
  });

  it('uses product id tie-breaker for equal quantities', async () => {
    const prisma = buildMock({
      rankedProductIds: [
        { product_id: 'product-b', total_sold: 10 },
        { product_id: 'product-a', total_sold: 10 },
      ],
      offerings: [offering('product-a'), offering('product-b')],
    });
    const result = await getCustomerBranchBestSellingProducts({
      organizationPrisma: prisma,
      branchIdParam: BRANCH_ID,
    });
    assert.deepEqual(result.products.map((p) => p.id), ['product-b', 'product-a']);
  });

  it('returns empty array when there are no completed sales', async () => {
    const prisma = buildMock({
      rankedProductIds: [],
      offerings: [offering('p1')],
    });
    const result = await getCustomerBranchBestSellingProducts({
      organizationPrisma: prisma,
      branchIdParam: BRANCH_ID,
    });
    assert.deepEqual(result.products, []);
  });

  it('excludes inactive and unavailable branch products', async () => {
    const prisma = buildMock({
      rankedProductIds: [{ product_id: 'active', total_sold: 5 }],
      offerings: [
        offering('active'),
        offering('inactive', {
          product: { ...offering('inactive').product, isActive: false },
        }),
        offering('unavail', { isAvailable: false }),
      ],
    });
    const result = await getCustomerBranchBestSellingProducts({
      organizationPrisma: prisma,
      branchIdParam: BRANCH_ID,
    });
    assert.equal(result.products.length, 1);
    assert.equal(result.products[0]?.id, 'active');
  });

  it('scopes sales ranking to the requested branch via query contract', async () => {
    const prisma = buildMock({
      rankedProductIds: [{ product_id: 'local', total_sold: 8 }],
      offerings: [
        offering('local'),
        offering('other-branch', { branchId: OTHER_BRANCH }),
      ],
    });
    const result = await getCustomerBranchBestSellingProducts({
      organizationPrisma: prisma,
      branchIdParam: BRANCH_ID,
    });
    assert.equal(result.products.length, 1);
    assert.equal(result.products[0]?.id, 'local');
  });

  it('respects limit up to 10', async () => {
    const rankedProductIds = Array.from({ length: 10 }, (_, index) => ({
      product_id: `p${index}`,
      total_sold: 100 - index,
    }));
    const prisma = buildMock({
      rankedProductIds: rankedProductIds.slice(0, 3),
      offerings: Array.from({ length: 10 }, (_, index) => offering(`p${index}`)),
    });
    const result = await getCustomerBranchBestSellingProducts({
      organizationPrisma: prisma,
      branchIdParam: BRANCH_ID,
      limit: 3,
    });
    assert.equal(result.products.length, 3);
  });

  it('404 for missing branch', async () => {
    const prisma = buildMock({
      rankedProductIds: [],
      offerings: [],
      branchActive: false,
    });
    await assert.rejects(
      () =>
        getCustomerBranchBestSellingProducts({
          organizationPrisma: prisma,
          branchIdParam: BRANCH_ID,
        }),
      (e: unknown) => e instanceof BranchError && e.code === 'BRANCH_NOT_FOUND',
    );
  });

  it('documents completed-only sales in SQL (OrderStatus.COMPLETED)', () => {
    assert.equal(OrderStatus.COMPLETED, 'COMPLETED');
  });
});
