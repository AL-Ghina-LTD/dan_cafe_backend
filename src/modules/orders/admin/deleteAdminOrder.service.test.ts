import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  CupRewardGrantStatus,
  CupRewardTransactionType,
  LoyaltyTransactionType,
  OrderStatus,
  PaymentStatus,
} from '@prisma/client-organization';

import { deleteAdminOrder } from './deleteAdminOrder.service';
import { OrderError } from '../errors';

const ORDER_ID = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const CUSTOMER_ID = '11111111-1111-4111-8111-111111111111';
const BRANCH_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const GRANT_ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

function adminStaff() {
  return {
    userId: 'admin',
    roles: ['ADMIN'],
    assignedBranchIds: [],
    isOrganizationAdmin: true,
  };
}

function managerStaff() {
  return {
    userId: 'manager',
    roles: ['MANAGER'],
    assignedBranchIds: [BRANCH_ID],
    isOrganizationAdmin: false,
  };
}

function baseOrder(overrides: Record<string, unknown> = {}) {
  return {
    id: ORDER_ID,
    orderNumber: 'ORD-20260101-0001',
    customerUserId: CUSTOMER_ID,
    branchId: BRANCH_ID,
    status: OrderStatus.PENDING,
    paymentStatus: PaymentStatus.UNPAID,
    cupRewardUsed: false,
    cupRewardGrantId: null,
    cupRewardRestoredAt: null,
    loyaltyPointsRedeemed: 0,
    items: [],
    cancellationRequest: null,
    ...overrides,
  };
}

type DeleteMockState = {
  order: Record<string, unknown> | null;
  loyaltyTx: Array<Record<string, unknown>>;
  loyaltyWallet: { pointsBalance: number } | null;
  cupTx: Array<Record<string, unknown>>;
  cupAccount: { currentProgress: number; availableFreeCups: number } | null;
  grants: Array<Record<string, unknown>>;
  deletedOrderIds: string[];
};

function buildDeleteMockPrisma(state: DeleteMockState) {
  return {
    $transaction: async (fn: (tx: ReturnType<typeof buildDeleteTx>) => Promise<unknown>) =>
      fn(buildDeleteTx(state)),
  };
}

function buildDeleteTx(state: DeleteMockState) {
  return {
    $queryRaw: async (query: TemplateStringsArray) => {
      const sql = query.join(' ');
      if (sql.includes('customer_loyalty_wallets')) {
        if (!state.loyaltyWallet) {
          throw new Error('Loyalty wallet missing after ensure');
        }
        return [{ points_balance: state.loyaltyWallet.pointsBalance }];
      }
      if (sql.includes('customer_cup_reward_accounts')) {
        if (!state.cupAccount) {
          throw new Error('Cup account missing after ensure');
        }
        return [
          {
            customerUserId: CUSTOMER_ID,
            currentProgress: state.cupAccount.currentProgress,
            availableFreeCups: state.cupAccount.availableFreeCups,
          },
        ];
      }
      if (sql.includes('FROM orders') || sql.includes('FROM "orders"')) {
        return state.order ? [{ id: ORDER_ID }] : [];
      }
      return [];
    },
    order: {
      findUnique: async () => state.order,
      update: async ({
        where,
        data,
      }: {
        where: { id: string };
        data: Record<string, unknown>;
      }) => {
        if (state.order && state.order.id === where.id) {
          state.order = { ...state.order, ...data };
        }
        return state.order;
      },
      deleteMany: async ({ where }: { where: { id: string } }) => {
        if (state.order?.id === where.id) {
          state.deletedOrderIds.push(where.id);
          state.order = null;
          return { count: 1 };
        }
        return { count: 0 };
      },
    },
    loyaltyTransaction: {
      findMany: async ({ where }: { where: { sourceOrderId: string } }) =>
        state.loyaltyTx.filter((row) => row.sourceOrderId === where.sourceOrderId),
      deleteMany: async ({ where }: { where: { sourceOrderId: string } }) => {
        const before = state.loyaltyTx.length;
        state.loyaltyTx = state.loyaltyTx.filter(
          (row) => row.sourceOrderId !== where.sourceOrderId,
        );
        return { count: before - state.loyaltyTx.length };
      },
    },
    customerLoyaltyWallet: {
      findUnique: async () =>
        state.loyaltyWallet
          ? { customerUserId: CUSTOMER_ID, pointsBalance: state.loyaltyWallet.pointsBalance }
          : null,
      create: async () => {
        state.loyaltyWallet = { pointsBalance: 0 };
        return state.loyaltyWallet;
      },
      update: async ({ data }: { data: { pointsBalance: number } }) => {
        if (!state.loyaltyWallet) {
          state.loyaltyWallet = { pointsBalance: 0 };
        }
        state.loyaltyWallet.pointsBalance = data.pointsBalance;
        return state.loyaltyWallet;
      },
    },
    cupRewardTransaction: {
      findMany: async ({ where }: { where: { sourceOrderId: string } }) =>
        state.cupTx.filter((row) => row.sourceOrderId === where.sourceOrderId),
      deleteMany: async ({ where }: { where: { sourceOrderId: string } }) => {
        const before = state.cupTx.length;
        state.cupTx = state.cupTx.filter((row) => row.sourceOrderId !== where.sourceOrderId);
        return { count: before - state.cupTx.length };
      },
    },
    customerCupRewardAccount: {
      findUnique: async () =>
        state.cupAccount
          ? {
              customerUserId: CUSTOMER_ID,
              currentProgress: state.cupAccount.currentProgress,
              availableFreeCups: state.cupAccount.availableFreeCups,
            }
          : null,
      create: async () => {
        state.cupAccount = { currentProgress: 0, availableFreeCups: 0 };
        return state.cupAccount;
      },
      update: async ({
        data,
      }: {
        data: { currentProgress: number; availableFreeCups: number };
      }) => {
        if (!state.cupAccount) {
          state.cupAccount = { currentProgress: 0, availableFreeCups: 0 };
        }
        state.cupAccount = { ...data };
        return state.cupAccount;
      },
    },
    cupRewardGrant: {
      count: async ({
        where,
      }: {
        where: {
          id: { in: string[] };
          status: string;
          redeemedOrderId: { not: string };
        };
      }) =>
        state.grants.filter(
          (g) =>
            where.id.in.includes(g.id as string) &&
            g.status === where.status &&
            g.redeemedOrderId !== where.redeemedOrderId.not,
        ).length,
      updateMany: async () => ({ count: 1 }),
      deleteMany: async ({ where }: { where: { id: { in: string[] } } }) => {
        const before = state.grants.length;
        state.grants = state.grants.filter((g) => !where.id.in.includes(g.id as string));
        return { count: before - state.grants.length };
      },
    },
  };
}

describe('deleteAdminOrder', () => {
  it('rejects MANAGER at service layer', async () => {
    const state: DeleteMockState = {
      order: baseOrder(),
      loyaltyTx: [],
      loyaltyWallet: null,
      cupTx: [],
      cupAccount: null,
      grants: [],
      deletedOrderIds: [],
    };
    const prisma = buildDeleteMockPrisma(state);
    await assert.rejects(
      () =>
        deleteAdminOrder({
          organizationPrisma: prisma as never,
          staff: managerStaff(),
          orderIdParam: ORDER_ID,
        }),
      (err: unknown) => err instanceof OrderError && err.code === 'ORDER_FORBIDDEN',
    );
  });

  it('deletes order and reverses loyalty ledger', async () => {
    const state: DeleteMockState = {
      order: baseOrder(),
      loyaltyTx: [
        {
          sourceOrderId: ORDER_ID,
          type: LoyaltyTransactionType.REDEEM,
          pointsDelta: -50,
        },
      ],
      loyaltyWallet: { pointsBalance: 100 },
      cupTx: [],
      cupAccount: null,
      grants: [],
      deletedOrderIds: [],
    };
    const prisma = buildDeleteMockPrisma(state);
    const result = await deleteAdminOrder({
      organizationPrisma: prisma as never,
      staff: adminStaff(),
      orderIdParam: ORDER_ID,
    });
    assert.equal(result.orderNumber, 'ORD-20260101-0001');
    assert.deepEqual(state.deletedOrderIds, [ORDER_ID]);
    assert.equal(state.loyaltyTx.length, 0);
    assert.equal(state.loyaltyWallet?.pointsBalance, 150);
  });

  it('blocks delete when loyalty reversal would negative balance', async () => {
    const state: DeleteMockState = {
      order: baseOrder(),
      loyaltyTx: [
        {
          sourceOrderId: ORDER_ID,
          type: LoyaltyTransactionType.EARN,
          pointsDelta: 80,
        },
      ],
      loyaltyWallet: { pointsBalance: 30 },
      cupTx: [],
      cupAccount: null,
      grants: [],
      deletedOrderIds: [],
    };
    const prisma = buildDeleteMockPrisma(state);
    await assert.rejects(
      () =>
        deleteAdminOrder({
          organizationPrisma: prisma as never,
          staff: adminStaff(),
          orderIdParam: ORDER_ID,
        }),
      (err: unknown) =>
        err instanceof OrderError && err.code === 'ORDER_DELETE_BLOCKED_LOYALTY_BALANCE',
    );
    assert.equal(state.deletedOrderIds.length, 0);
  });

  it('blocks delete when earned cup grant was spent on another order', async () => {
    const state: DeleteMockState = {
      order: baseOrder(),
      loyaltyTx: [],
      loyaltyWallet: null,
      cupTx: [
        {
          sourceOrderId: ORDER_ID,
          type: CupRewardTransactionType.FREE_CUP_EARNED,
          progressDelta: -5,
          availableFreeCupsDelta: 1,
          cupRewardGrantId: GRANT_ID,
        },
      ],
      cupAccount: { currentProgress: 0, availableFreeCups: 1 },
      grants: [
        {
          id: GRANT_ID,
          status: CupRewardGrantStatus.REDEEMED,
          redeemedOrderId: '99999999-9999-4999-8999-999999999999',
        },
      ],
      deletedOrderIds: [],
    };
    const prisma = buildDeleteMockPrisma(state);
    await assert.rejects(
      () =>
        deleteAdminOrder({
          organizationPrisma: prisma as never,
          staff: adminStaff(),
          orderIdParam: ORDER_ID,
        }),
      (err: unknown) =>
        err instanceof OrderError && err.code === 'ORDER_DELETE_BLOCKED_CUP_REWARD',
    );
    assert.equal(state.deletedOrderIds.length, 0);
  });
});
