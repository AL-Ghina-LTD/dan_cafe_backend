import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';
import { BranchStatus, Prisma } from '@prisma/client-organization';

import { BranchError } from '../branches/errors';
import { getCustomerBranchMenu } from '../menu/customer/getBranchMenu.service';
import { addCustomerFavourite } from './addCustomerFavourite.service';
import { listCustomerFavourites } from './listCustomerFavourites.service';
import { removeCustomerFavourite } from './removeCustomerFavourite.service';
import { FavouriteError } from './errors';

const BRANCH_ID = '11111111-1111-4111-8111-111111111111';
const CUSTOMER_A = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const CUSTOMER_B = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const PRODUCT_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const CATEGORY_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

const productRow = {
  id: PRODUCT_ID,
  code: 'LATTE',
  nameEn: 'Latte',
  nameAr: 'لاتيه',
  descriptionEn: null,
  descriptionAr: null,
  imageUrl: null,
  price: { toFixed: () => '18.00' },
  isActive: true,
  sortOrder: 0,
  createdAt: new Date('2024-01-01T00:00:00.000Z'),
  category: {
    id: CATEGORY_ID,
    code: 'COFFEE',
    nameEn: 'Coffee',
    nameAr: 'قهوة',
    sortOrder: 0,
    createdAt: new Date('2024-01-01T00:00:00.000Z'),
    isActive: true,
  },
};

describe('customer product favourites services', () => {
  it('add is idempotent for duplicate requests', async () => {
    const favourites = new Map<string, { customerUserId: string; productId: string }>();
    const prisma = {
      product: {
        findFirst: async () => ({ id: PRODUCT_ID }),
      },
      customerProductFavourite: {
        create: async (args: { data: { customerUserId: string; productId: string } }) => {
          const key = `${args.data.customerUserId}:${args.data.productId}`;
          if (favourites.has(key)) {
            const error = new Prisma.PrismaClientKnownRequestError('Unique', {
              code: 'P2002',
              clientVersion: 'test',
            });
            throw error;
          }
          favourites.set(key, args.data);
          return { id: 'fav-1', ...args.data };
        },
      },
    } as unknown as OrganizationPrismaClient;

    const first = await addCustomerFavourite({
      organizationPrisma: prisma,
      customerUserId: CUSTOMER_A,
      productIdParam: PRODUCT_ID,
    });
    const second = await addCustomerFavourite({
      organizationPrisma: prisma,
      customerUserId: CUSTOMER_A,
      productIdParam: PRODUCT_ID,
    });

    assert.equal(first.created, true);
    assert.equal(second.created, false);
    assert.equal(favourites.size, 1);
  });

  it('rejects inactive products', async () => {
    const prisma = {
      product: {
        findFirst: async () => null,
      },
    } as unknown as OrganizationPrismaClient;

    await assert.rejects(
      () =>
        addCustomerFavourite({
          organizationPrisma: prisma,
          customerUserId: CUSTOMER_A,
          productIdParam: PRODUCT_ID,
        }),
      (error: unknown) => {
        assert.ok(error instanceof FavouriteError);
        assert.equal(error.code, 'PRODUCT_NOT_FOUND');
        return true;
      },
    );
  });

  it('remove is safe when favourite is absent', async () => {
    const prisma = {
      customerProductFavourite: {
        deleteMany: async () => ({ count: 0 }),
      },
    } as unknown as OrganizationPrismaClient;

    const result = await removeCustomerFavourite({
      organizationPrisma: prisma,
      customerUserId: CUSTOMER_A,
      productIdParam: PRODUCT_ID,
    });
    assert.equal(result.removed, false);
  });

  it('list returns branch availability and preserves favourites across branches', async () => {
    const prisma = {
      branch: {
        findFirst: async () => ({ id: BRANCH_ID }),
      },
      customerProductFavourite: {
        findMany: async () => [
          {
            product: productRow,
          },
        ],
      },
      branchProduct: {
        findMany: async () => [{ productId: PRODUCT_ID, isAvailable: false }],
      },
    } as unknown as OrganizationPrismaClient;

    const result = await listCustomerFavourites({
      organizationPrisma: prisma,
      customerUserId: CUSTOMER_A,
      branchIdParam: BRANCH_ID,
    });

    assert.equal(result.products.length, 1);
    assert.equal(result.products[0]?.isFavourite, true);
    assert.equal(result.products[0]?.isAvailable, false);
  });

  it('menu sets isFavourite for authenticated customer only', async () => {
    const favouriteRows = [{ productId: PRODUCT_ID }];
    const prisma = {
      branch: {
        findFirst: async (args: { where: { status: BranchStatus } }) => {
          assert.equal(args.where.status, BranchStatus.ACTIVE);
          return { id: BRANCH_ID, code: 'B1', nameEn: 'Branch', nameAr: 'فرع' };
        },
      },
      branchProduct: {
        count: async () => 1,
        findMany: async () => [
          {
            isAvailable: true,
            product: productRow,
          },
        ],
      },
      customerProductFavourite: {
        findMany: async (args: { where: { customerUserId: string } }) => {
          assert.equal(args.where.customerUserId, CUSTOMER_A);
          return favouriteRows;
        },
      },
    } as unknown as OrganizationPrismaClient;

    const menu = await getCustomerBranchMenu({
      organizationPrisma: prisma,
      branchIdParam: BRANCH_ID,
      customerUserId: CUSTOMER_A,
    });
    assert.equal(menu.products[0]?.isFavourite, true);

    const guestMenu = await getCustomerBranchMenu({
      organizationPrisma: prisma,
      branchIdParam: BRANCH_ID,
    });
    assert.equal(guestMenu.products[0]?.isFavourite, false);
  });

  it('list rejects unknown branch', async () => {
    const prisma = {
      branch: {
        findFirst: async () => null,
      },
    } as unknown as OrganizationPrismaClient;

    await assert.rejects(
      () =>
        listCustomerFavourites({
          organizationPrisma: prisma,
          customerUserId: CUSTOMER_A,
          branchIdParam: BRANCH_ID,
        }),
      (error: unknown) => {
        assert.ok(error instanceof BranchError);
        return true;
      },
    );
  });

  it('remove only affects the requested customer scope in deleteMany filter', async () => {
    let captured: Record<string, unknown> | undefined;
    const prisma = {
      customerProductFavourite: {
        deleteMany: async (args: { where: { customerUserId: string; productId: string } }) => {
          captured = args.where;
          return { count: 1 };
        },
      },
    } as unknown as OrganizationPrismaClient;

    await removeCustomerFavourite({
      organizationPrisma: prisma,
      customerUserId: CUSTOMER_B,
      productIdParam: PRODUCT_ID,
    });

    assert.deepEqual(captured, {
      customerUserId: CUSTOMER_B,
      productId: PRODUCT_ID,
    });
  });
});