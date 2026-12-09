import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';
import { BranchStatus, OrderStatus, Prisma } from '@prisma/client-organization';

import { BranchError } from '../../branches/errors';
import { parseBranchIdParam } from '../../branches/parseBranchId';
import { loadCustomerFavouriteProductIds } from '../../favourites/customerFavouriteProductIds';
import {
  applyFavouriteFlagsToMenuProducts,
  toCustomerMenuProduct,
  type CustomerMenuProduct,
} from './branchMenuDto';

const DEFAULT_BEST_SELLING_LIMIT = 5;
const MAX_BEST_SELLING_LIMIT = 10;

export type CustomerBranchBestSellingProducts = {
  products: CustomerMenuProduct[];
};

type RankedProductRow = {
  product_id: string;
  total_sold: number;
};

function normalizeLimit(limit?: number): number {
  if (limit === undefined || Number.isNaN(limit)) {
    return DEFAULT_BEST_SELLING_LIMIT;
  }
  return Math.min(Math.max(Math.trunc(limit), 1), MAX_BEST_SELLING_LIMIT);
}

export async function getCustomerBranchBestSellingProducts(input: {
  organizationPrisma: OrganizationPrismaClient;
  branchIdParam: string;
  customerUserId?: string;
  limit?: number;
}): Promise<CustomerBranchBestSellingProducts> {
  const branchId = parseBranchIdParam(input.branchIdParam);
  const limit = normalizeLimit(input.limit);

  const branch = await input.organizationPrisma.branch.findFirst({
    where: { id: branchId, status: BranchStatus.ACTIVE },
    select: { id: true },
  });
  if (!branch) {
    throw new BranchError('BRANCH_NOT_FOUND', 404, 'Branch not found');
  }

  const ranked = await input.organizationPrisma.$queryRaw<RankedProductRow[]>(
    Prisma.sql`
      SELECT
        oi.product_id,
        SUM(oi.quantity)::int AS total_sold
      FROM order_items oi
      INNER JOIN orders o ON o.id = oi.order_id
      INNER JOIN branch_products bp
        ON bp.branch_id = ${branchId}::uuid
        AND bp.product_id = oi.product_id
      INNER JOIN products p ON p.id = oi.product_id
      INNER JOIN categories c ON c.id = p.category_id
      WHERE o.branch_id = ${branchId}::uuid
        AND o.status = ${OrderStatus.COMPLETED}::"OrderStatus"
        AND bp.is_available = true
        AND p.is_active = true
        AND c.is_active = true
      GROUP BY oi.product_id
      ORDER BY total_sold DESC, oi.product_id ASC
      LIMIT ${limit}
    `,
  );

  if (ranked.length === 0) {
    return { products: [] };
  }

  const rankOrder = ranked.map((row) => row.product_id);
  const offerings = await input.organizationPrisma.branchProduct.findMany({
    where: {
      branchId,
      productId: { in: rankOrder },
      isAvailable: true,
      product: {
        isActive: true,
        category: { isActive: true },
      },
    },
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
  });

  const offeringByProductId = new Map(
    offerings.map((row) => [row.productId, row] as const),
  );

  const products: CustomerMenuProduct[] = [];
  for (const productId of rankOrder) {
    const row = offeringByProductId.get(productId);
    if (!row) continue;
    products.push(
      toCustomerMenuProduct({
        ...row.product,
        isAvailable: row.isAvailable,
      }),
    );
  }

  if (input.customerUserId && products.length > 0) {
    const favouriteIds = await loadCustomerFavouriteProductIds({
      organizationPrisma: input.organizationPrisma,
      customerUserId: input.customerUserId,
      productIds: products.map((product) => product.id),
    });
    return { products: applyFavouriteFlagsToMenuProducts(products, favouriteIds) };
  }

  return { products };
}
