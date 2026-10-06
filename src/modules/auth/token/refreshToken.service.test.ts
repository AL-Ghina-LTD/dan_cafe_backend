import assert from 'node:assert/strict';
import { describe, it, beforeEach, afterEach } from 'node:test';

import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';
import {
  OrganizationUserStatus,
  RefreshTokenAuthMethod,
} from '@prisma/client-organization';
import jwt from 'jsonwebtoken';

import { AuthError } from '../errors';
import { getOrgJwtAudience, getOrgJwtIssuer } from '../jwt/orgJwt.config';
import { hashRefreshToken } from '../refresh/generateRefreshToken';
import { refreshAccessToken } from './refreshToken.service';

const JWT_SECRET = 'test-org-jwt-secret-min-16-chars';
const FAMILY_ID = '11111111-1111-4111-8111-111111111111';
const USER_ID = '22222222-2222-4222-8222-222222222222';
const TOKEN_ROW_ID = '33333333-3333-4333-8333-333333333333';
const RAW_TOKEN = 'raw-refresh-token-for-tests-base64url';
const TOKEN_HASH = hashRefreshToken(RAW_TOKEN);

type RefreshRow = {
  id: string;
  user_id: string;
  token_hash: string;
  token_family_id: string;
  expires_at: Date;
  revoked_at: Date | null;
  consumed_at: Date | null;
  auth_method: RefreshTokenAuthMethod;
  replaced_by_token_id?: string | null;
};

type MockStore = {
  refreshRow: RefreshRow;
  refreshRows: RefreshRow[];
  user: {
    id: string;
    status: OrganizationUserStatus;
    deletedAt: Date | null;
    passwordLockedUntil: Date | null;
  };
  roles: string[];
  updates: Array<{ id: string; data: Record<string, unknown> }>;
  creates: Array<Record<string, unknown>>;
  familyRevokes: string[];
  transactionCalls: number;
  lockQueue: Array<() => void>;
};

function createMockPrisma(overrides?: Partial<RefreshRow>): {
  prisma: OrganizationPrismaClient;
  store: MockStore;
} {
  const store: MockStore = {
    refreshRow: {
      id: TOKEN_ROW_ID,
      user_id: USER_ID,
      token_hash: TOKEN_HASH,
      token_family_id: FAMILY_ID,
      expires_at: new Date('2026-11-05T00:00:00.000Z'),
      revoked_at: null,
      consumed_at: null,
      auth_method: RefreshTokenAuthMethod.OTP,
      ...overrides,
    },
    refreshRows: [],
    user: {
      id: USER_ID,
      status: OrganizationUserStatus.ACTIVE,
      deletedAt: null,
      passwordLockedUntil: null,
    },
    roles: ['CUSTOMER'],
    updates: [],
    creates: [],
    familyRevokes: [],
    transactionCalls: 0,
    lockQueue: [],
  };
  store.refreshRows.push(store.refreshRow);

  const tx = {
    $queryRaw: async () => {
      const row = store.refreshRows.find((r) => r.token_hash === TOKEN_HASH);
      return row ? [{ ...row }] : [];
    },
    refreshToken: {
      create: async (args: { data: Record<string, unknown> }) => {
        store.creates.push(args.data);
        const id = '44444444-4444-4444-8444-444444444444';
        store.refreshRows.push({
          id,
          user_id: args.data.userId as string,
          token_hash: args.data.tokenHash as string,
          token_family_id: args.data.tokenFamilyId as string,
          expires_at: args.data.expiresAt as Date,
          revoked_at: null,
          consumed_at: null,
          auth_method: (args.data.authMethod as RefreshTokenAuthMethod) ?? RefreshTokenAuthMethod.OTP,
        });
        return { id };
      },
      update: async (args: { where: { id: string }; data: Record<string, unknown> }) => {
        store.updates.push({ id: args.where.id, data: args.data });
        const row = store.refreshRows.find((r) => r.id === args.where.id);
        if (row) {
          if (args.data.consumedAt) {
            row.consumed_at = args.data.consumedAt as Date;
          }
          if (args.data.replacedByTokenId) {
            row.replaced_by_token_id = args.data.replacedByTokenId as string;
          }
        }
        return row;
      },
      updateMany: async (args: {
        where: { tokenFamilyId: string; revokedAt: null };
        data: { revokedAt: Date };
      }) => {
        store.familyRevokes.push(args.where.tokenFamilyId);
        for (const row of store.refreshRows) {
          if (row.token_family_id === args.where.tokenFamilyId) {
            row.revoked_at = args.data.revokedAt;
          }
        }
        return { count: 1 };
      },
    },
    organizationUser: {
      findFirst: async (args: { where: { id: string } }) => {
        if (args.where.id !== store.user.id) {
          return null;
        }
        return {
          id: store.user.id,
          status: store.user.status,
          deletedAt: store.user.deletedAt,
          passwordLockedUntil: store.user.passwordLockedUntil,
          phoneE164: '+966501234567',
          email: null,
          fullName: null,
        };
      },
    },
    userRole: {
      findMany: async (args: { where: { userId: string } }) =>
        store.roles.map((key) => ({ role: { key } })),
    },
  };

  const prisma = {
    $transaction: async (fn: (client: typeof tx) => Promise<unknown>) => {
      store.transactionCalls += 1;
      return fn(tx);
    },
  } as unknown as OrganizationPrismaClient;

  return { prisma, store };
}

const baseInput = {
  organizationId: 'org-platform-uuid',
  organizationSlug: 'dan-cafe',
  refreshTokenRaw: RAW_TOKEN,
  ipAddress: '203.0.113.10',
  userAgent: 'flutter-test',
  now: new Date('2026-10-06T00:00:00.000Z'),
};

describe('refreshAccessToken', () => {
  const envBackup = { ...process.env };

  beforeEach(() => {
    process.env = { ...envBackup };
    process.env.ORG_JWT_SECRET = JWT_SECRET;
    process.env.NODE_ENV = 'test';
  });

  afterEach(() => {
    process.env = envBackup;
  });

  it('refreshes with new access and refresh tokens', async () => {
    const { prisma, store } = createMockPrisma();
    const result = await refreshAccessToken({ ...baseInput, organizationPrisma: prisma });

    assert.ok(result.accessToken);
    assert.ok(result.refreshToken);
    assert.notEqual(result.refreshToken, RAW_TOKEN);
    assert.equal(result.accessTokenExpiresIn, 900);
    assert.equal(store.updates.length, 1);
    assert.ok(store.updates[0]?.data.consumedAt);
    assert.equal(store.creates.length, 1);
    assert.equal(store.creates[0]?.tokenFamilyId, FAMILY_ID);
    assert.notEqual(store.creates[0]?.tokenHash, result.refreshToken);
    assert.equal(store.creates[0]?.tokenHash, hashRefreshToken(result.refreshToken));
  });

  it('issues access JWT with organization and role claims', async () => {
    const { prisma } = createMockPrisma();
    const result = await refreshAccessToken({ ...baseInput, organizationPrisma: prisma });
    const decoded = jwt.verify(result.accessToken, JWT_SECRET, {
      issuer: getOrgJwtIssuer(),
      audience: getOrgJwtAudience(),
    }) as jwt.JwtPayload;
    assert.equal(decoded.sub, USER_ID);
    assert.equal(decoded.organizationId, baseInput.organizationId);
    assert.equal(decoded.organizationSlug, baseInput.organizationSlug);
    assert.deepEqual(decoded.roles, ['CUSTOMER']);
  });

  it('rejects expired refresh token', async () => {
    const { prisma } = createMockPrisma({
      expires_at: new Date('2026-01-01T00:00:00.000Z'),
    });
    await assert.rejects(
      () => refreshAccessToken({ ...baseInput, organizationPrisma: prisma }),
      (error: unknown) => {
        assert.ok(error instanceof AuthError);
        assert.equal(error.code, 'AUTH_REFRESH_EXPIRED');
        return true;
      },
    );
  });

  it('rejects revoked refresh token', async () => {
    const { prisma } = createMockPrisma({
      revoked_at: new Date('2026-10-01T00:00:00.000Z'),
    });
    await assert.rejects(
      () => refreshAccessToken({ ...baseInput, organizationPrisma: prisma }),
      (error: unknown) => {
        assert.ok(error instanceof AuthError);
        assert.equal(error.code, 'AUTH_REFRESH_REVOKED');
        return true;
      },
    );
  });

  it('detects consumed token reuse and revokes family', async () => {
    const { prisma, store } = createMockPrisma({
      consumed_at: new Date('2026-10-05T00:00:00.000Z'),
    });
    await assert.rejects(
      () => refreshAccessToken({ ...baseInput, organizationPrisma: prisma }),
      (error: unknown) => {
        assert.ok(error instanceof AuthError);
        assert.equal(error.code, 'AUTH_REFRESH_REUSED');
        return true;
      },
    );
    assert.deepEqual(store.familyRevokes, [FAMILY_ID]);
  });

  it('rejects invalid refresh token hash', async () => {
    const { prisma, store } = createMockPrisma();
    store.refreshRows = [];
    await assert.rejects(
      () => refreshAccessToken({ ...baseInput, organizationPrisma: prisma }),
      (error: unknown) => {
        assert.ok(error instanceof AuthError);
        assert.equal(error.code, 'AUTH_REFRESH_INVALID');
        return true;
      },
    );
  });

  it('rejects disabled user', async () => {
    const { prisma, store } = createMockPrisma();
    store.user.status = OrganizationUserStatus.DISABLED;
    await assert.rejects(
      () => refreshAccessToken({ ...baseInput, organizationPrisma: prisma }),
      (error: unknown) => {
        assert.ok(error instanceof AuthError);
        assert.equal(error.code, 'AUTH_ACCOUNT_DISABLED');
        return true;
      },
    );
  });

  it('rejects locked user', async () => {
    const { prisma, store } = createMockPrisma();
    store.user.status = OrganizationUserStatus.LOCKED;
    await assert.rejects(
      () => refreshAccessToken({ ...baseInput, organizationPrisma: prisma }),
      (error: unknown) => {
        assert.ok(error instanceof AuthError);
        assert.equal(error.code, 'AUTH_ACCOUNT_LOCKED');
        return true;
      },
    );
  });

  it('rejects soft-deleted user', async () => {
    const { prisma, store } = createMockPrisma();
    store.user.deletedAt = new Date('2026-09-01T00:00:00.000Z');
    await assert.rejects(
      () => refreshAccessToken({ ...baseInput, organizationPrisma: prisma }),
      (error: unknown) => {
        assert.ok(error instanceof AuthError);
        assert.equal(error.code, 'AUTH_ACCOUNT_NOT_AVAILABLE');
        return true;
      },
    );
  });

  it('rejects user without CUSTOMER role', async () => {
    const { prisma, store } = createMockPrisma();
    store.roles = ['EMPLOYEE'];
    await assert.rejects(
      () => refreshAccessToken({ ...baseInput, organizationPrisma: prisma }),
      (error: unknown) => {
        assert.ok(error instanceof AuthError);
        assert.equal(error.code, 'AUTH_CUSTOMER_ACCESS_DENIED');
        return true;
      },
    );
  });

  it('refreshes staff PASSWORD session and preserves auth method', async () => {
    const { prisma, store } = createMockPrisma({
      auth_method: RefreshTokenAuthMethod.PASSWORD,
    });
    store.roles = ['MANAGER'];
    const result = await refreshAccessToken({ ...baseInput, organizationPrisma: prisma });
    assert.ok(result.accessToken);
    assert.equal(store.creates[0]?.authMethod, RefreshTokenAuthMethod.PASSWORD);
    const decoded = jwt.verify(result.accessToken, JWT_SECRET) as jwt.JwtPayload;
    assert.deepEqual(decoded.roles, ['MANAGER']);
  });

  it('rejects staff refresh when user loses staff role', async () => {
    const { prisma, store } = createMockPrisma({
      auth_method: RefreshTokenAuthMethod.PASSWORD,
    });
    store.roles = ['CUSTOMER'];
    await assert.rejects(
      () => refreshAccessToken({ ...baseInput, organizationPrisma: prisma }),
      (error: unknown) => {
        assert.ok(error instanceof AuthError);
        assert.equal(error.code, 'AUTH_STAFF_ACCESS_DENIED');
        return true;
      },
    );
  });

  it('uses tenant-scoped prisma transaction', async () => {
    const { prisma, store } = createMockPrisma();
    await refreshAccessToken({ ...baseInput, organizationPrisma: prisma });
    assert.equal(store.transactionCalls, 1);
  });

  it('after rotation, presenting the old refresh token triggers reuse detection', async () => {
    const { prisma, store } = createMockPrisma();
    await refreshAccessToken({ ...baseInput, organizationPrisma: prisma });
    assert.ok(store.refreshRow.consumed_at);

    await assert.rejects(
      () => refreshAccessToken({ ...baseInput, organizationPrisma: prisma }),
      (error: unknown) => {
        assert.ok(error instanceof AuthError);
        assert.equal(error.code, 'AUTH_REFRESH_REUSED');
        return true;
      },
    );
    assert.deepEqual(store.familyRevokes, [FAMILY_ID]);
  });
});
