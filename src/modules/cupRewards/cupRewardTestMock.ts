import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';
import { CupRewardGrantStatus, CupRewardTransactionType, OrderStatus } from '@prisma/client-organization';

import { BUSINESS_CONFIG_KEYS } from '../businessConfig/registry';

export type CupMockAccount = {
  customerUserId: string;
  currentProgress: number;
  availableFreeCups: number;
};

export type CupMockGrant = {
  id: string;
  customerUserId: string;
  rewardValueMinor: number;
  configSnapshotJson: unknown;
  earnedAt: Date;
  status: CupRewardGrantStatus;
  redeemedOrderId: string | null;
};

export type CupMockTransaction = {
  id: string;
  customerUserId: string;
  type: CupRewardTransactionType;
  progressDelta: number;
  progressAfter: number;
  availableFreeCupsDelta: number;
  availableFreeCupsAfter: number;
  rewardValueMinor?: number | null;
  sourceOrderId: string | null;
  cupRewardGrantId?: string | null;
  configSnapshotJson: unknown;
  createdAt: Date;
};

export type CupMockState = {
  settings: Map<string, { valueJson: unknown }>;
  accounts: CupMockAccount[];
  grants?: CupMockGrant[];
  transactions: CupMockTransaction[];
  branches?: Map<string, { cupRewardsEnabled: boolean }>;
};

export function defaultCupEnabledSettings(): Map<string, { valueJson: unknown }> {
  return new Map([
    [BUSINESS_CONFIG_KEYS.CUPS_ENABLED, { valueJson: true }],
    [BUSINESS_CONFIG_KEYS.CUPS_FREE_CUP_NUMBER, { valueJson: 7 }],
    [BUSINESS_CONFIG_KEYS.CUPS_REWARD_VALUE_MINOR, { valueJson: 1500 }],
  ]);
}

function grantsOf(state: CupMockState): CupMockGrant[] {
  if (!state.grants) {
    state.grants = [];
  }
  return state.grants;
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

  const priorBranch = tx.branch as
    | { findUnique: (args: unknown) => Promise<unknown> }
    | undefined;

  tx.branch = {
    findUnique: async (args: {
      where: { id: string };
      include?: unknown;
      select?: { cupRewardsEnabled?: boolean };
    }) => {
      if (priorBranch?.findUnique) {
        const result = await priorBranch.findUnique(args);
        if (!result) return null;
        if (args.select?.cupRewardsEnabled) {
          const enabled = (result as { cupRewardsEnabled?: boolean }).cupRewardsEnabled;
          return { cupRewardsEnabled: enabled ?? false };
        }
        return result;
      }
      const row = state.branches?.get(args.where.id);
      if (!row) return null;
      if (args.select?.cupRewardsEnabled) {
        return { cupRewardsEnabled: row.cupRewardsEnabled };
      }
      return row;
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

  tx.cupRewardGrant = {
    create: async ({
      data,
    }: {
      data: {
        id: string;
        customerUserId: string;
        rewardValueMinor: number;
        configSnapshotJson: unknown;
        earnedAt: Date;
        status: CupRewardGrantStatus;
      };
    }) => {
      const row: CupMockGrant = {
        id: data.id,
        customerUserId: data.customerUserId,
        rewardValueMinor: data.rewardValueMinor,
        configSnapshotJson: data.configSnapshotJson,
        earnedAt: data.earnedAt,
        status: data.status,
        redeemedOrderId: null,
      };
      grantsOf(state).push(row);
      return row;
    },
    count: async ({
      where,
    }: {
      where: { customerUserId: string; status: CupRewardGrantStatus };
    }) =>
      grantsOf(state).filter(
        (g) => g.customerUserId === where.customerUserId && g.status === where.status,
      ).length,
    findFirst: async ({
      where,
      orderBy,
      select,
    }: {
      where: { customerUserId: string; status: CupRewardGrantStatus };
      orderBy: { earnedAt: 'asc' | 'desc' };
      select: { rewardValueMinor: true };
    }) => {
      const sorted = grantsOf(state)
        .filter(
          (g) => g.customerUserId === where.customerUserId && g.status === where.status,
        )
        .sort((a, b) => a.earnedAt.getTime() - b.earnedAt.getTime());
      const row = orderBy.earnedAt === 'asc' ? sorted[0] : sorted[sorted.length - 1];
      if (!row) return null;
      if (select.rewardValueMinor) {
        return { rewardValueMinor: row.rewardValueMinor };
      }
      return row;
    },
    updateMany: async ({
      where,
      data,
    }: {
      where: {
        id?: string;
        customerUserId?: string;
        status?: CupRewardGrantStatus;
        redeemedOrderId?: string | null;
      };
      data: {
        status?: CupRewardGrantStatus;
        redeemedAt?: Date | null;
        redeemedOrderId?: string | null;
      };
    }) => {
      let count = 0;
      for (const grant of grantsOf(state)) {
        if (where.id && grant.id !== where.id) continue;
        if (where.customerUserId && grant.customerUserId !== where.customerUserId) continue;
        if (where.status && grant.status !== where.status) continue;
        if (where.redeemedOrderId !== undefined && grant.redeemedOrderId !== where.redeemedOrderId) {
          continue;
        }
        if (data.status !== undefined) grant.status = data.status;
        if (data.redeemedOrderId !== undefined) grant.redeemedOrderId = data.redeemedOrderId;
        count += 1;
      }
      return { count };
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
    create: async ({
      data,
    }: {
      data: Omit<CupMockTransaction, 'createdAt'> & { createdAt?: Date };
    }) => {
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
      const row: CupMockTransaction = {
        ...data,
        createdAt: data.createdAt ?? new Date(),
      };
      state.transactions.push(row);
      return row;
    },
  };

  const priorQueryRaw = tx.$queryRaw as
    | ((strings: TemplateStringsArray, ...values: unknown[]) => Promise<unknown[]>)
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
    if (sql.includes('cup_reward_grants')) {
      const customerUserId = values[0] as string;
      const sorted = grantsOf(state)
        .filter(
          (g) =>
            g.customerUserId === customerUserId &&
            g.status === CupRewardGrantStatus.AVAILABLE,
        )
        .sort((a, b) => a.earnedAt.getTime() - b.earnedAt.getTime());
      const row = sorted[0];
      if (!row) return [];
      return [
        {
          id: row.id,
          reward_value_minor: row.rewardValueMinor,
          config_snapshot_json: row.configSnapshotJson,
          earned_at: row.earnedAt,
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
  branchId: string;
  cupProcessedAt: Date | null;
  cupRewardUsed?: boolean;
  cupRewardRestoredAt?: Date | null;
  cupRewardGrantId?: string | null;
  cupRewardValueMinor?: number;
  cupRewardConfigSnapshotJson?: unknown;
  customerUserId?: string;
};

export function buildStandaloneCupPrisma(
  initial?: Partial<CupMockState> & { orders?: Record<string, CupMockOrderState> },
): OrganizationPrismaClient & { __cup: CupMockState; __orders: Record<string, CupMockOrderState> } {
  const defaultBranchId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const branches =
    initial?.branches ??
    new Map([[defaultBranchId, { cupRewardsEnabled: true }]]);

  const state: CupMockState = {
    settings: initial?.settings ?? defaultCupEnabledSettings(),
    accounts: initial?.accounts ?? [],
    grants: initial?.grants ?? [],
    transactions: initial?.transactions ?? [],
    branches,
  };

  const orderState: Record<string, CupMockOrderState> = initial?.orders ?? {
    'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee': {
      status: OrderStatus.COMPLETED,
      branchId: defaultBranchId,
      cupProcessedAt: null,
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
        branchId: row.branchId,
        status: row.status,
        cupProcessedAt: row.cupProcessedAt,
        cupRewardUsed: row.cupRewardUsed ?? false,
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
    branchId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    status: OrderStatus.COMPLETED,
    cupProcessedAt: null as Date | null,
    cupRewardUsed: false,
    ...overrides,
  };
}

export function cupGrantAvailable(input: {
  id: string;
  customerUserId: string;
  rewardValueMinor: number;
  earnedAt?: Date;
}): CupMockGrant {
  return {
    id: input.id,
    customerUserId: input.customerUserId,
    rewardValueMinor: input.rewardValueMinor,
    configSnapshotJson: { rewardValueMinor: input.rewardValueMinor },
    earnedAt: input.earnedAt ?? new Date('2026-01-01T00:00:00.000Z'),
    status: CupRewardGrantStatus.AVAILABLE,
    redeemedOrderId: null,
  };
}
