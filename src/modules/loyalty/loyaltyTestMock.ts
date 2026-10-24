import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';
import { LoyaltyTransactionType, OrderStatus } from '@prisma/client-organization';

import { BUSINESS_CONFIG_KEYS } from '../businessConfig/registry';

export type LoyaltyMockWallet = {
  customerUserId: string;
  pointsBalance: number;
};

export type LoyaltyMockTransaction = {
  id: string;
  customerUserId: string;
  type: LoyaltyTransactionType;
  pointsDelta: number;
  balanceAfter: number;
  sourceOrderId: string;
  eligibleAmountMinor: number;
  earnConfigSnapshotJson: unknown;
  createdAt: Date;
};

export type LoyaltyMockState = {
  settings: Map<string, { valueJson: unknown }>;
  wallets: LoyaltyMockWallet[];
  transactions: LoyaltyMockTransaction[];
};

export function defaultLoyaltyEnabledSettings(): Map<string, { valueJson: unknown }> {
  return new Map([
    [BUSINESS_CONFIG_KEYS.LOYALTY_ENABLED, { valueJson: true }],
    [BUSINESS_CONFIG_KEYS.LOYALTY_SPEND_AMOUNT_MINOR, { valueJson: 500 }],
    [BUSINESS_CONFIG_KEYS.LOYALTY_POINTS_PER_SPEND_BLOCK, { valueJson: 1 }],
  ]);
}

/** Prisma subset for loyalty unit/integration tests. */
export function attachLoyaltyMockToTx(
  tx: Record<string, unknown>,
  state: LoyaltyMockState,
): void {
  tx.businessSetting = {
    findUnique: async ({ where }: { where: { key: string } }) => {
      const row = state.settings.get(where.key);
      if (!row) return null;
      return { key: where.key, valueJson: row.valueJson };
    },
  };

  tx.customerLoyaltyWallet = {
    findUnique: async ({ where }: { where: { customerUserId: string } }) => {
      return (
        state.wallets.find((w) => w.customerUserId === where.customerUserId) ?? null
      );
    },
    create: async ({
      data,
    }: {
      data: { customerUserId: string; pointsBalance: number };
    }) => {
      if (state.wallets.some((w) => w.customerUserId === data.customerUserId)) {
        const err = new Error('unique') as Error & { code: string };
        err.code = 'P2002';
        throw err;
      }
      const row = { ...data };
      state.wallets.push(row);
      return row;
    },
    update: async ({
      where,
      data,
    }: {
      where: { customerUserId: string };
      data: { pointsBalance: number };
    }) => {
      const row = state.wallets.find((w) => w.customerUserId === where.customerUserId);
      if (!row) throw new Error('wallet missing');
      row.pointsBalance = data.pointsBalance;
      return row;
    },
  };

  tx.loyaltyTransaction = {
    findUnique: async ({ where }: { where: { sourceOrderId?: string } }) => {
      if (where.sourceOrderId) {
        return (
          state.transactions.find((t) => t.sourceOrderId === where.sourceOrderId) ?? null
        );
      }
      return null;
    },
    findFirst: async ({
      where,
    }: {
      where: {
        sourceOrderId?: string;
        type?: LoyaltyTransactionType;
      };
    }) => {
      return (
        state.transactions.find((t) => {
          if (where.sourceOrderId && t.sourceOrderId !== where.sourceOrderId) return false;
          if (where.type && t.type !== where.type) return false;
          return true;
        }) ?? null
      );
    },
    create: async ({ data }: { data: Omit<LoyaltyMockTransaction, 'createdAt'> & { createdAt?: Date } }) => {
      if (
        state.transactions.some(
          (t) => t.sourceOrderId === data.sourceOrderId && t.type === data.type,
        )
      ) {
        const err = new Error('unique') as Error & { code: string };
        err.code = 'P2002';
        throw err;
      }
      const row: LoyaltyMockTransaction = {
        ...data,
        createdAt: data.createdAt ?? new Date(),
      };
      state.transactions.push(row);
      return row;
    },
    count: async ({ where }: { where: { customerUserId?: string; type?: LoyaltyTransactionType } }) => {
      return state.transactions.filter((t) => {
        if (where.customerUserId && t.customerUserId !== where.customerUserId) return false;
        if (where.type && t.type !== where.type) return false;
        return true;
      }).length;
    },
    findMany: async ({
      where,
      orderBy,
      skip,
      take,
      include,
    }: {
      where: { customerUserId?: string; type?: LoyaltyTransactionType };
      orderBy?: { createdAt: 'desc' | 'asc' };
      skip?: number;
      take?: number;
      include?: { sourceOrder?: { select: { orderNumber: true } } };
    }) => {
      let rows = state.transactions.filter((t) => {
        if (where.customerUserId && t.customerUserId !== where.customerUserId) return false;
        if (where.type && t.type !== where.type) return false;
        return true;
      });
      if (orderBy?.createdAt === 'desc') {
        rows = [...rows].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
      }
      if (skip) rows = rows.slice(skip);
      if (take) rows = rows.slice(0, take);
      if (include?.sourceOrder) {
        return rows.map((t) => ({
          ...t,
          sourceOrder: { orderNumber: 'DC-TEST-001' },
        }));
      }
      return rows;
    },
  };

  const priorQueryRaw = tx.$queryRaw as
    | ((strings: TemplateStringsArray, ...values: unknown[]) => Promise<unknown>)
    | undefined;

  tx.$queryRaw = async (strings: TemplateStringsArray, ...values: unknown[]) => {
    const sql = strings.join('');
    if (sql.includes('customer_loyalty_wallets')) {
      const customerUserId = values[0] as string;
      const wallet = state.wallets.find((w) => w.customerUserId === customerUserId);
      if (!wallet) {
        return [];
      }
      return [{ points_balance: wallet.pointsBalance }];
    }
    if (priorQueryRaw) {
      return priorQueryRaw(strings, ...values);
    }
    return [];
  };
}

type LoyaltyMockOrderState = {
  status: OrderStatus;
  loyaltyProcessedAt: Date | null;
  loyaltyPointsRedeemed?: number;
  loyaltyRedemptionRestoredAt?: Date | null;
  loyaltyRedemptionConfigSnapshotJson?: unknown;
  customerUserId?: string;
};

export function buildStandaloneLoyaltyPrisma(
  initial?: Partial<LoyaltyMockState> & {
    orders?: Record<string, LoyaltyMockOrderState>;
  },
): OrganizationPrismaClient & { __loyalty: LoyaltyMockState } {
  const state: LoyaltyMockState = {
    settings: initial?.settings ?? defaultLoyaltyEnabledSettings(),
    wallets: initial?.wallets ?? [],
    transactions: initial?.transactions ?? [],
  };

  const orderState: Record<string, LoyaltyMockOrderState> = initial?.orders ?? {
    'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee': {
      status: OrderStatus.COMPLETED,
      loyaltyProcessedAt: null,
    },
  };

  const tx: Record<string, unknown> = {};
  attachLoyaltyMockToTx(tx, state);

  tx.order = {
    updateMany: async ({
      where,
      data,
    }: {
      where: {
        id?: string;
        status?: OrderStatus;
        loyaltyProcessedAt?: null;
        loyaltyPointsRedeemed?: { gt: number };
        loyaltyRedemptionRestoredAt?: null;
      };
      data: {
        loyaltyProcessedAt?: Date;
        loyaltyRedemptionRestoredAt?: Date;
      };
    }) => {
      const id = where.id;
      if (!id) return { count: 0 };
      const row = orderState[id];
      if (!row) return { count: 0 };
      if (where.status !== undefined && where.status !== row.status) return { count: 0 };
      if (where.loyaltyProcessedAt === null && row.loyaltyProcessedAt != null) {
        return { count: 0 };
      }
      if (
        where.loyaltyRedemptionRestoredAt === null &&
        row.loyaltyRedemptionRestoredAt != null
      ) {
        return { count: 0 };
      }
      if (
        where.loyaltyPointsRedeemed?.gt !== undefined &&
        (row.loyaltyPointsRedeemed ?? 0) <= where.loyaltyPointsRedeemed.gt
      ) {
        return { count: 0 };
      }
      if (data.loyaltyProcessedAt !== undefined) {
        row.loyaltyProcessedAt = data.loyaltyProcessedAt;
      }
      if (data.loyaltyRedemptionRestoredAt !== undefined) {
        row.loyaltyRedemptionRestoredAt = data.loyaltyRedemptionRestoredAt;
      }
      return { count: 1 };
    },
  };

  const client = {
    ...tx,
    $transaction: async (fn: (inner: typeof tx) => Promise<unknown>) => fn(tx),
    __loyalty: state,
    __orders: orderState,
  };

  return client as unknown as OrganizationPrismaClient & {
    __loyalty: LoyaltyMockState;
    __orders: Record<string, LoyaltyMockOrderState>;
  };
}

export function loyaltyOrderRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
    customerUserId: '11111111-1111-4111-8111-111111111111',
    status: OrderStatus.COMPLETED,
    totalAmountMinor: 2700,
    loyaltyProcessedAt: null as Date | null,
    ...overrides,
  };
}
