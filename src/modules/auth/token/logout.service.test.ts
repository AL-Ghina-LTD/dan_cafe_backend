import assert from 'node:assert/strict';
import { describe, it, beforeEach, afterEach } from 'node:test';

import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';
import { OrganizationUserStatus } from '@prisma/client-organization';

import { AuthError } from '../errors';
import { hashRefreshToken } from '../refresh/generateRefreshToken';
import { refreshAccessToken } from './refreshToken.service';
import { logoutCustomerSession } from './logout.service';

const USER_ID = '22222222-2222-4222-8222-222222222222';
const OTHER_USER_ID = '33333333-3333-4333-8333-333333333333';
const FAMILY_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const FAMILY_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const RAW_TOKEN_A = 'logout-test-refresh-token-a';
const RAW_TOKEN_B = 'logout-test-refresh-token-b-other-device';
const HASH_A = hashRefreshToken(RAW_TOKEN_A);
const HASH_B = hashRefreshToken(RAW_TOKEN_B);

type RefreshRow = {
  id: string;
  user_id: string;
  token_hash: string;
  token_family_id: string;
  expires_at: Date;
  revoked_at: Date | null;
  consumed_at: Date | null;
};

function createLogoutMock(): {
  prisma: OrganizationPrismaClient;
  rows: RefreshRow[];
} {
  const rows: RefreshRow[] = [
    {
      id: 'row-a',
      user_id: USER_ID,
      token_hash: HASH_A,
      token_family_id: FAMILY_A,
      expires_at: new Date('2026-11-05T00:00:00.000Z'),
      revoked_at: null,
      consumed_at: null,
    },
    {
      id: 'row-b',
      user_id: USER_ID,
      token_hash: HASH_B,
      token_family_id: FAMILY_B,
      expires_at: new Date('2026-11-05T00:00:00.000Z'),
      revoked_at: null,
      consumed_at: null,
    },
  ];

  const tx = {
    $queryRaw: async (args: unknown) => {
      const hash = HASH_A;
      const row = rows.find((r) => r.token_hash === hash);
      return row ? [{ ...row }] : [];
    },
    refreshToken: {
      updateMany: async (args: {
        where: { tokenFamilyId: string; revokedAt: null };
        data: { revokedAt: Date };
      }) => {
        let count = 0;
        for (const row of rows) {
          if (
            row.token_family_id === args.where.tokenFamilyId &&
            row.revoked_at === null
          ) {
            row.revoked_at = args.data.revokedAt;
            count += 1;
          }
        }
        return { count };
      },
    },
  };

  const prisma = {
    $transaction: async (fn: (client: typeof tx) => Promise<unknown>) => fn(tx),
  } as unknown as OrganizationPrismaClient;

  return { prisma, rows };
}

function createRefreshMockFromRows(rows: RefreshRow[]): OrganizationPrismaClient {
  const tx = {
    $queryRaw: async () => {
      const active = rows.find(
        (r) => r.token_hash === HASH_A && !r.revoked_at && !r.consumed_at,
      );
      return active ? [{ ...active }] : [];
    },
    refreshToken: {
      create: async (args: { data: Record<string, unknown> }) => {
        rows.push({
          id: 'new-row',
          user_id: args.data.userId as string,
          token_hash: args.data.tokenHash as string,
          token_family_id: args.data.tokenFamilyId as string,
          expires_at: args.data.expiresAt as Date,
          revoked_at: null,
          consumed_at: null,
        });
        return { id: 'new-row' };
      },
      update: async (args: { where: { id: string }; data: Record<string, unknown> }) => {
        const row = rows.find((r) => r.id === args.where.id);
        if (row && args.data.consumedAt) {
          row.consumed_at = args.data.consumedAt as Date;
        }
        return row;
      },
      updateMany: async (args: {
        where: { tokenFamilyId: string; revokedAt: null };
        data: { revokedAt: Date };
      }) => {
        for (const row of rows) {
          if (row.token_family_id === args.where.tokenFamilyId) {
            row.revoked_at = args.data.revokedAt;
          }
        }
        return { count: 1 };
      },
    },
    organizationUser: {
      findFirst: async () => ({
        id: USER_ID,
        status: OrganizationUserStatus.ACTIVE,
        deletedAt: null,
        passwordLockedUntil: null,
      }),
    },
    userRole: {
      findMany: async () => [{ role: { key: 'CUSTOMER' } }],
    },
  };

  return {
    $transaction: async (fn: (client: typeof tx) => Promise<unknown>) => fn(tx),
  } as unknown as OrganizationPrismaClient;
}

describe('logoutCustomerSession', () => {
  it('revokes only the matching token family', async () => {
    const { prisma, rows } = createLogoutMock();
    const tx = {
      $queryRaw: async () => [{ ...rows[0]! }],
      refreshToken: {
        updateMany: async (args: {
          where: { tokenFamilyId: string; revokedAt: null };
          data: { revokedAt: Date };
        }) => {
          for (const row of rows) {
            if (row.token_family_id === args.where.tokenFamilyId) {
              row.revoked_at = args.data.revokedAt;
            }
          }
          return { count: 1 };
        },
      },
    };
    (prisma as unknown as { $transaction: (fn: (c: typeof tx) => Promise<unknown>) => Promise<unknown> }).$transaction =
      async (fn) => fn(tx);

    const result = await logoutCustomerSession({
      organizationPrisma: prisma,
      authenticatedUserId: USER_ID,
      refreshTokenRaw: RAW_TOKEN_A,
      now: new Date('2026-10-06T00:00:00.000Z'),
    });

    assert.equal(result.loggedOut, true);
    assert.equal(rows[0]?.revoked_at?.toISOString(), '2026-10-06T00:00:00.000Z');
    assert.equal(rows[1]?.revoked_at, null);
  });

  it('rejects refresh token belonging to another user', async () => {
    const rows: RefreshRow[] = [
      {
        id: 'row-a',
        user_id: OTHER_USER_ID,
        token_hash: HASH_A,
        token_family_id: FAMILY_A,
        expires_at: new Date('2026-11-05T00:00:00.000Z'),
        revoked_at: null,
        consumed_at: null,
      },
    ];
    const prisma = createRefreshMockFromRows(rows);
    await assert.rejects(
      () =>
        logoutCustomerSession({
          organizationPrisma: prisma,
          authenticatedUserId: USER_ID,
          refreshTokenRaw: RAW_TOKEN_A,
        }),
      (error: unknown) => {
        assert.ok(error instanceof AuthError);
        assert.equal(error.code, 'AUTH_REFRESH_SESSION_MISMATCH');
        return true;
      },
    );
  });

  it('is idempotent when family already revoked', async () => {
    const rows: RefreshRow[] = [
      {
        id: 'row-a',
        user_id: USER_ID,
        token_hash: HASH_A,
        token_family_id: FAMILY_A,
        expires_at: new Date('2026-11-05T00:00:00.000Z'),
        revoked_at: new Date('2026-10-05T00:00:00.000Z'),
        consumed_at: null,
      },
    ];
    const tx = {
      $queryRaw: async () => [{ ...rows[0]! }],
      refreshToken: { updateMany: async () => ({ count: 0 }) },
    };
    const prisma = {
      $transaction: async (fn: (client: typeof tx) => Promise<unknown>) => fn(tx),
    } as unknown as OrganizationPrismaClient;

    const result = await logoutCustomerSession({
      organizationPrisma: prisma,
      authenticatedUserId: USER_ID,
      refreshTokenRaw: RAW_TOKEN_A,
    });
    assert.equal(result.alreadyRevoked, true);
  });
});

describe('logout blocks refresh', () => {
  const envBackup = { ...process.env };

  beforeEach(() => {
    process.env = { ...envBackup };
    process.env.ORG_JWT_SECRET = 'test-org-jwt-secret-min-16-chars';
  });

  afterEach(() => {
    process.env = envBackup;
  });

  it('refresh fails with AUTH_REFRESH_REVOKED after logout', async () => {
    const rows: RefreshRow[] = [
      {
        id: 'row-a',
        user_id: USER_ID,
        token_hash: HASH_A,
        token_family_id: FAMILY_A,
        expires_at: new Date('2026-11-05T00:00:00.000Z'),
        revoked_at: null,
        consumed_at: null,
      },
    ];

    const sharedTxFactory = () => ({
      $queryRaw: async () => {
        const row = rows.find((r) => r.token_hash === HASH_A);
        return row ? [{ ...row }] : [];
      },
      refreshToken: {
        create: async () => ({ id: 'new' }),
        update: async () => ({}),
        updateMany: async (args: {
          where: { tokenFamilyId: string; revokedAt: null };
          data: { revokedAt: Date };
        }) => {
          for (const row of rows) {
            if (row.token_family_id === args.where.tokenFamilyId) {
              row.revoked_at = args.data.revokedAt;
            }
          }
          return { count: 1 };
        },
      },
      organizationUser: {
        findFirst: async () => ({
          id: USER_ID,
          status: OrganizationUserStatus.ACTIVE,
          deletedAt: null,
          passwordLockedUntil: null,
          phoneE164: '+966501234567',
          email: null,
          fullName: null,
        }),
      },
      userRole: {
        findMany: async () => [{ role: { key: 'CUSTOMER' } }],
      },
    });

    const prisma = {
      $transaction: async (fn: (client: ReturnType<typeof sharedTxFactory>) => Promise<unknown>) =>
        fn(sharedTxFactory()),
    } as unknown as OrganizationPrismaClient;

    await logoutCustomerSession({
      organizationPrisma: prisma,
      authenticatedUserId: USER_ID,
      refreshTokenRaw: RAW_TOKEN_A,
      now: new Date('2026-10-06T00:00:00.000Z'),
    });

    await assert.rejects(
      () =>
        refreshAccessToken({
          organizationId: 'org-uuid',
          organizationSlug: 'dan-cafe',
          organizationPrisma: prisma,
          refreshTokenRaw: RAW_TOKEN_A,
          ipAddress: null,
          userAgent: null,
          now: new Date('2026-10-06T00:00:00.000Z'),
        }),
      (error: unknown) => {
        assert.ok(error instanceof AuthError);
        assert.equal(error.code, 'AUTH_REFRESH_REVOKED');
        return true;
      },
    );
  });
});
