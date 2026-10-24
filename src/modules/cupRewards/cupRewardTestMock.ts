import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';
import { CupRewardTransactionType, OrderStatus } from '@prisma/client-organization';

import { BUSINESS_CONFIG_KEYS } from '../businessConfig/registry';

export type CupMockAccount = {
  customerUserId: string;
  currentProgress: number;
  availableFreeCups: number;
};

export type CupMockTransaction = {
  id: string;
  customerUserId: string;
  type: CupRewardTransactionType;
  progressDelta: number;
  progressAfter: number;
  availableFreeCupsDelta: number;
  availableFreeCupsAfter: number;
  sourceOrderId: string | null;
  configSnapshotJson: unknown;
  createdAt: Date;
};

export type CupMockState = {
  settings: Map<string, { valueJson: unknown }>;
  accounts: CupMockAccount[];
  transactions: CupMockTransaction[];
};

export function defaultCupEnabledSettings(): Map<string, { valueJson: unknown }> {
  return new Map([
    [BUSINESS_CONFIG_KEYS.CUPS_ENABLED, { valueJson: true }],
    [BUSINESS_CONFIG_KEYS.CUPS_FREE_CUP_NUMBER, { valueJson: 7 }],
  ]);
}

export function attachCupMockToTx(tx: Record<string, unknown>, state: CupMockState): void {
  const priorBusinessSetting = tx.businessSetting as
    | { findUnique: (args: { where: { key: string } }) => Promise<unknown> }
    | undefined;

  tx.businessSetting = {
    findUnique: async ({ where }: { where: { key: string } }) => {
      const row = state.settings.get(where.key);
      if (row) {
        return { key: where.key, valueJson: row.valueJson };
      }
      if (priorBusinessSetting?.findUnique) {
        return priorBusinessSetting.findUnique({ where });
      }
      return null;
    },
  };

  tx.customerCupRewardAccount = {
    findUnique: async ({ where }: { where: { customerUserId: string } }) =>
      state.accounts.find((a) => a.customerUserId === where.customerUserId) ?? null,
    create: async ({ data }: { data: { customerUserId: string } }) => {
      if (state.accounts.some((a) => a.customerUserId === data.customerUserId)) {
        const err = new Error('unique') as Error & { code: string };
        err.code = 'P2002';
        throw err;
      }
      const row: CupMockAccount = {
        customerUserId: data.customerUserId,
        currentProgress: 0,
        availableFreeCups: 0,
      };
      state.accounts.push(row);
      return row;
    },
    update: async ({
      where,
      data,
    }: {
      where: { customerUserId: string };
      data: Partial<CupMockAccount>;
    }) => {
      const row = state.accounts.find((a) => a.customerUserId === where.customerUserId);
      if (!row) throw new Error('account missing');
      Object.assign(row, data);
      return row;
    },
  };

  tx.cupRewardTransaction = {
    findFirst: async ({
      where,
    }: {
      where: { sourceOrderId?: string; type?: CupRewardTransactionType };
    }) =>
      state.transactions.find((t) => {
        if (where.sourceOrderId && t.sourceOrderId !== where.sourceOrderId) return false;
        if (where.type && t.type !== where.type) return false;
        return true;
      }) ?? null,
    create: async ({ data }: { data: Omit<CupMockTransaction, 'createdAt'> & { createdAt?: Date } }) => {
      if (
        data.sourceOrderId &&
        state.transactions.some(
          (t) => t.sourceOrderId === data.sourceOrderId && t.type === data.type,
        )
      ) {
        const err = new Error('unique') as Error & { code: string };
        err.code = 'P2002';
        throw err;
      }
      const row: CupMockTransaction = { ...data, createdAt: data.createdAt ?? new Date() };
      state.transactions.push(row);
      return row;
    },
  };

  const priorQueryRaw = tx.$queryRaw as
    | ((strings: TemplateStringsArray, ...values: unknown[]) => Promise<unknown>)
    | undefined;

  tx.$queryRaw = async (strings: TemplateStringsArray, ...values: unknown[]) => {
    const sql = strings.join('');
    if (sql.includes('customer_cup_reward_accounts')) {
      const customerUserId = values[0] as string;
      const account = state.accounts.find((a) => a.customerUserId === customerUserId);
      if (!account) return [];
      return [
        {
          customerUserId: account.customerUserId,
          currentProgress: account.currentProgress,
          availableFreeCups: account.availableFreeCups,
        },
      ];
    }
    if (priorQueryRaw) {
      return priorQueryRaw(strings, ...values);
    }
    return [];
  };
}

type CupMockOrderState = {
  status: OrderStatus;
  cupProcessedAt: Date | null;
  cupRewardUsed?: boolean;
  cupRewardRestoredAt?: Date | null;
  cupRewardConfigSnapshotJson?: unknown;
  customerUserId?: string;
  items?: Array<{ isCupRewardEligibleSnapshot: boolean }>;
};

export function buildStandaloneCupPrisma(
  initial?: Partial<CupMockState> & { orders?: Record<string, CupMockOrderState> },
): OrganizationPrismaClient & { __cup: CupMockState; __orders: Record<string, CupMockOrderState> } {
  const state: CupMockState = {
    settings: initial?.settings ?? defaultCupEnabledSettings(),
    accounts: initial?.accounts ?? [],
    transactions: initial?.transactions ?? [],
  };

  const orderState: Record<string, CupMockOrderState> = initial?.orders ?? {
    'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee': {
      status: OrderStatus.COMPLETED,
      cupProcessedAt: null,
      items: [{ isCupRewardEligibleSnapshot: true }],
    },
  };

  const tx: Record<string, unknown> = {};
  attachCupMockToTx(tx, state);

  tx.order = {
    updateMany: async ({
      where,
      data,
    }: {
      where: {
        id?: string;
        status?: OrderStatus;
        cupProcessedAt?: null;
        cupRewardUsed?: boolean;
        cupRewardRestoredAt?: null;
      };
      data: {
        cupProcessedAt?: Date;
        cupRewardRestoredAt?: Date;
      };
    }) => {
      const id = where.id;
      if (!id) return { count: 0 };
      const row = orderState[id];
      if (!row) return { count: 0 };
      if (where.status !== undefined && where.status !== row.status) return { count: 0 };
      if (where.cupProcessedAt === null && row.cupProcessedAt != null) return { count: 0 };
      if (where.cupRewardRestoredAt === null && row.cupRewardRestoredAt != null) {
        return { count: 0 };
      }
      if (where.cupRewardUsed === true && !row.cupRewardUsed) return { count: 0 };
      if (data.cupProcessedAt !== undefined) row.cupProcessedAt = data.cupProcessedAt;
      if (data.cupRewardRestoredAt !== undefined) {
        row.cupRewardRestoredAt = data.cupRewardRestoredAt;
      }
      return { count: 1 };
    },
    findUniqueOrThrow: async ({ where }: { where: { id: string } }) => {
      const row = orderState[where.id];
      if (!row) throw new Error('order missing');
      return {
        id: where.id,
        customerUserId: row.customerUserId ?? '11111111-1111-4111-8111-111111111111',
        status: row.status,
        cupProcessedAt: row.cupProcessedAt,
        cupRewardUsed: row.cupRewardUsed ?? false,
        items: row.items ?? [{ isCupRewardEligibleSnapshot: true }],
      };
    },
    update: async () => ({}),
  };

  const client = {
    ...tx,
    $transaction: async (fn: (inner: typeof tx) => Promise<unknown>) => fn(tx),
    __cup: state,
    __orders: orderState,
  };

  return client as unknown as OrganizationPrismaClient & {
    __cup: CupMockState;
    __orders: Record<string, CupMockOrderState>;
  };
}

export function cupOrderRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
    customerUserId: '11111111-1111-4111-8111-111111111111',
    status: OrderStatus.COMPLETED,
    cupProcessedAt: null as Date | null,
    cupRewardUsed: false,
    items: [{ isCupRewardEligibleSnapshot: true }],
    ...overrides,
  };
}
