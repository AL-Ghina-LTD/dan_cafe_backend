import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { Prisma } from '@prisma/client-organization';

import { OrderError } from '../orders/errors';
import { consumeBranchProductStock } from './consumeBranchProductStock';

const BRANCH_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const PRODUCT_A = '11111111-1111-4111-8111-111111111111';
const PRODUCT_B = '22222222-2222-4222-8222-222222222222';

function createMockTx(initial: Record<string, number>) {
  const quantities = { ...initial };

  const tx = {
    $queryRaw: async (_query: TemplateStringsArray, ...values: unknown[]) => {
      const productId = String(values[1]);
      const qty = quantities[productId] ?? 0;
      return [{ branch_product_id: `bp-${productId}`, quantity: qty }];
    },
    $executeRaw: async (_query: TemplateStringsArray, ...values: unknown[]) => {
      const requested = Number(values[0]);
      const branchProductId = String(values[1]).replace('::uuid', '');
      const productId = branchProductId.replace('bp-', '');
      const current = quantities[productId] ?? 0;
      if (current < requested) {
        return 0;
      }
      quantities[productId] = current - requested;
      return 1;
    },
  };

  return { tx: tx as unknown as Prisma.TransactionClient, quantities };
}

describe('consumeBranchProductStock', () => {
  it('decrements multiple lines atomically when all sufficient', async () => {
    const { tx, quantities } = createMockTx({ [PRODUCT_A]: 10, [PRODUCT_B]: 3 });

    await consumeBranchProductStock(tx, BRANCH_ID, [
      { productId: PRODUCT_B, quantity: 1 },
      { productId: PRODUCT_A, quantity: 2 },
    ]);

    assert.equal(quantities[PRODUCT_A], 8);
    assert.equal(quantities[PRODUCT_B], 2);
  });

  it('fails entire consume when any line insufficient', async () => {
    const { tx, quantities } = createMockTx({ [PRODUCT_A]: 10, [PRODUCT_B]: 0 });

    await assert.rejects(
      () =>
        consumeBranchProductStock(tx, BRANCH_ID, [
          { productId: PRODUCT_A, quantity: 2 },
          { productId: PRODUCT_B, quantity: 1 },
        ]),
      (error: unknown) => error instanceof OrderError && error.code === 'ORDER_INSUFFICIENT_STOCK',
    );

    assert.equal(quantities[PRODUCT_A], 10);
    assert.equal(quantities[PRODUCT_B], 0);
  });

  it('rejects when conditional update loses race (concurrent oversell guard)', async () => {
    const { tx, quantities } = createMockTx({ [PRODUCT_A]: 5 });
    const raceTx = {
      ...tx,
      $executeRaw: async () => 0,
    } as unknown as Prisma.TransactionClient;

    await assert.rejects(
      () => consumeBranchProductStock(raceTx, BRANCH_ID, [{ productId: PRODUCT_A, quantity: 5 }]),
      (error: unknown) => error instanceof OrderError && error.code === 'ORDER_INSUFFICIENT_STOCK',
    );

    assert.equal(quantities[PRODUCT_A], 5);
  });
});
