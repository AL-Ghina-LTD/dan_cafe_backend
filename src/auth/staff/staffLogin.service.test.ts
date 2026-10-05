import assert from 'node:assert/strict';
import { describe, it, beforeEach, afterEach } from 'node:test';

import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';
import {
  OrganizationUserStatus,
  RefreshTokenAuthMethod,
} from '@prisma/client-organization';

import { AuthError } from '../errors';
import { hashPassword } from '../password/password.service';
import { MAX_FAILED_PASSWORD_ATTEMPTS } from '../password/password.config';
import { staffLogin } from './staffLogin.service';

const USER_ID = '22222222-2222-4222-8222-222222222222';
const NOW = new Date('2026-10-06T12:00:00.000Z');
const PASSWORD = 'SecurePass123!';

type MockUser = {
  id: string;
  email: string | null;
  passwordHash: string | null;
  fullName: string | null;
  status: OrganizationUserStatus;
  deletedAt: Date | null;
  failedPasswordAttempts: number;
  passwordLockedUntil: Date | null;
};

type MockStore = {
  user: MockUser | null;
  roles: string[];
  refreshCreates: Array<Record<string, unknown>>;
  userUpdates: Array<Record<string, unknown>>;
};

async function createStoreWithPassword(): Promise<MockStore> {
  const passwordHash = await hashPassword(PASSWORD);
  return {
    user: {
      id: USER_ID,
      email: 'manager@example.com',
      passwordHash,
      fullName: 'Test Manager',
      status: OrganizationUserStatus.ACTIVE,
      deletedAt: null,
      failedPasswordAttempts: 0,
      passwordLockedUntil: null,
    },
    roles: ['MANAGER'],
    refreshCreates: [],
    userUpdates: [],
  };
}

function createMockPrisma(store: MockStore): OrganizationPrismaClient {
  const tx = {
    organizationUser: {
      findFirst: async (args?: { where?: { deletedAt?: null } }) => {
        if (store.user && args?.where?.deletedAt === null && store.user.deletedAt) {
          return null;
        }
        return store.user;
      },
      update: async (args: { where: { id: string }; data: Record<string, unknown> }) => {
        store.userUpdates.push(args.data);
        if (store.user) {
          Object.assign(store.user, args.data);
        }
        return store.user;
      },
    },
    userRole: {
      findMany: async () => store.roles.map((key) => ({ role: { key } })),
    },
    refreshToken: {
      create: async (args: { data: Record<string, unknown> }) => {
        store.refreshCreates.push(args.data);
        return { id: 'refresh-id' };
      },
    },
  };

  return {
    $transaction: async (fn: (client: typeof tx) => Promise<unknown>) => fn(tx),
  } as unknown as OrganizationPrismaClient;
}

const baseInput = {
  organizationId: 'org-uuid',
  organizationSlug: 'dan-cafe',
  emailRaw: 'manager@example.com',
  passwordRaw: PASSWORD,
  ipAddress: '203.0.113.1',
  userAgent: 'jest',
  now: NOW,
};

describe('staffLogin', () => {
  const envBackup = { ...process.env };

  beforeEach(() => {
    process.env = { ...envBackup, ORG_JWT_SECRET: 'test-org-jwt-secret-min-16-chars', NODE_ENV: 'test' };
  });

  afterEach(() => {
    process.env = envBackup;
  });

  it('logs in ADMIN with tokens', async () => {
    const store = await createStoreWithPassword();
    store.roles = ['ADMIN'];
    store.user!.email = 'admin@example.com';
    const prisma = createMockPrisma(store);
    const result = await staffLogin({
      ...baseInput,
      emailRaw: 'admin@example.com',
      organizationPrisma: prisma,
    });
    assert.equal(result.roles[0], 'ADMIN');
    assert.ok(result.accessToken);
    assert.ok(result.refreshToken);
    assert.equal(store.refreshCreates[0]?.authMethod, RefreshTokenAuthMethod.PASSWORD);
  });

  it('logs in MANAGER and EMPLOYEE', async () => {
    for (const role of ['MANAGER', 'EMPLOYEE'] as const) {
      const store = await createStoreWithPassword();
      store.roles = [role];
      const prisma = createMockPrisma(store);
      const result = await staffLogin({ ...baseInput, organizationPrisma: prisma });
      assert.deepEqual(result.roles, [role]);
    }
  });

  it('denies CUSTOMER-only account', async () => {
    const store = await createStoreWithPassword();
    store.roles = ['CUSTOMER'];
    const prisma = createMockPrisma(store);
    await assert.rejects(
      () => staffLogin({ ...baseInput, organizationPrisma: prisma }),
      (error: unknown) => {
        assert.ok(error instanceof AuthError);
        assert.equal(error.code, 'AUTH_INVALID_CREDENTIALS');
        return true;
      },
    );
  });

  it('denies invalid password with generic error', async () => {
    const store = await createStoreWithPassword();
    const prisma = createMockPrisma(store);
    await assert.rejects(
      () =>
        staffLogin({
          ...baseInput,
          passwordRaw: 'wrong-password-here',
          organizationPrisma: prisma,
        }),
      (error: unknown) => {
        assert.ok(error instanceof AuthError);
        assert.equal(error.code, 'AUTH_INVALID_CREDENTIALS');
        return true;
      },
    );
    assert.equal(store.userUpdates[0]?.failedPasswordAttempts, 1);
  });

  it('denies unknown email without leaking existence', async () => {
    const store = await createStoreWithPassword();
    store.user = null;
    const prisma = createMockPrisma(store);
    await assert.rejects(
      () => staffLogin({ ...baseInput, organizationPrisma: prisma }),
      (error: unknown) => {
        assert.ok(error instanceof AuthError);
        assert.equal(error.code, 'AUTH_INVALID_CREDENTIALS');
        return true;
      },
    );
  });

  it('denies inactive user', async () => {
    const store = await createStoreWithPassword();
    store.user!.status = OrganizationUserStatus.DISABLED;
    const prisma = createMockPrisma(store);
    await assert.rejects(
      () => staffLogin({ ...baseInput, organizationPrisma: prisma }),
      (error: unknown) => error instanceof AuthError && error.code === 'AUTH_INVALID_CREDENTIALS',
    );
  });

  it('denies soft-deleted user', async () => {
    const store = await createStoreWithPassword();
    store.user!.deletedAt = NOW;
    const prisma = createMockPrisma(store);
    await assert.rejects(
      () => staffLogin({ ...baseInput, organizationPrisma: prisma }),
      (error: unknown) => error instanceof AuthError && error.code === 'AUTH_INVALID_CREDENTIALS',
    );
  });

  it('denies missing password hash', async () => {
    const store = await createStoreWithPassword();
    store.user!.passwordHash = null;
    const prisma = createMockPrisma(store);
    await assert.rejects(
      () => staffLogin({ ...baseInput, organizationPrisma: prisma }),
      (error: unknown) => error instanceof AuthError && error.code === 'AUTH_INVALID_CREDENTIALS',
    );
  });

  it('locks account after max failed attempts', async () => {
    const store = await createStoreWithPassword();
    store.user!.failedPasswordAttempts = MAX_FAILED_PASSWORD_ATTEMPTS - 1;
    const prisma = createMockPrisma(store);
    await assert.rejects(
      () =>
        staffLogin({
          ...baseInput,
          passwordRaw: 'wrong-password-here',
          organizationPrisma: prisma,
        }),
      (error: unknown) => error instanceof AuthError && error.code === 'AUTH_INVALID_CREDENTIALS',
    );
    assert.ok(store.user?.passwordLockedUntil);
    assert.equal(store.user?.failedPasswordAttempts, 0);
  });

  it('resets failed attempts on success', async () => {
    const store = await createStoreWithPassword();
    store.user!.failedPasswordAttempts = 2;
    const prisma = createMockPrisma(store);
    await staffLogin({ ...baseInput, organizationPrisma: prisma });
    assert.equal(store.user?.failedPasswordAttempts, 0);
    assert.equal(store.user?.passwordLockedUntil, null);
  });
});
