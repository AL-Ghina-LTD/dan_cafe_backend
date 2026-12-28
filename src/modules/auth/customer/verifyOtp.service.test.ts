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
import { hashOtpCode } from '../otp/hash';
import { hashRefreshToken } from '../refresh/generateRefreshToken';
import { verifyCustomerOtp } from './verifyOtp.service';

const PEPPER = 'test-pepper-min-16-chars!!';
const JWT_SECRET = 'test-org-jwt-secret-min-16-chars';

type ChallengeRow = {
  id: string;
  phone_e164: string;
  purpose: string;
  code_hash: string;
  expires_at: Date;
  consumed_at: Date | null;
  attempt_count: number;
  max_attempts: number;
  delivery_channel: string;
  developer_entry_id: string | null;
};

type MockUser = {
  id: string;
  phoneE164: string | null;
  email: string | null;
  fullName: string | null;
  status: OrganizationUserStatus;
  phoneVerifiedAt: Date | null;
  lastLoginAt: Date | null;
  passwordLockedUntil: Date | null;
  deletedAt: Date | null;
  createdAt: Date;
  isDeveloperAccount: boolean;
};

type MockStore = {
  challenge: ChallengeRow;
  users: MockUser[];
  userRoles: Array<{ userId: string; roleKey: string }>;
  memberships: Array<{ customerUserId: string; membershipToken: string }>;
  refreshCreates: Array<Record<string, unknown>>;
  transactionCalls: number;
};

const CUSTOMER_ROLE_ID = 'role-customer-uuid';
const EMPLOYEE_ROLE_ID = 'role-employee-uuid';

function createVerifyMockPrisma(initial?: Partial<ChallengeRow>): {
  prisma: OrganizationPrismaClient;
  store: MockStore;
} {
  const store: MockStore = {
    challenge: {
      id: '550e8400-e29b-41d4-a716-446655440000',
      phone_e164: '+966501234567',
      purpose: 'LOGIN',
      code_hash: hashOtpCode('123456'),
      expires_at: new Date('2026-10-05T01:00:00.000Z'),
      consumed_at: null,
      attempt_count: 0,
      max_attempts: 5,
      delivery_channel: 'SMS',
      developer_entry_id: null,
      ...initial,
    },
    users: [],
    userRoles: [],
    memberships: [],
    refreshCreates: [],
    transactionCalls: 0,
  };

  const tx = {
    $queryRaw: async () => [{ ...store.challenge }],
    otpChallenge: {
      update: async (args: {
        where: { id: string };
        data: {
          consumedAt?: Date;
          attemptCount?: number;
          lastAttemptAt?: Date;
        };
      }) => {
        if (args.data.attemptCount !== undefined) {
          store.challenge.attempt_count = args.data.attemptCount;
        }
        if (args.data.consumedAt) {
          store.challenge.consumed_at = args.data.consumedAt;
        }
        return store.challenge;
      },
    },
    organizationUser: {
      findFirst: async (args: { where: { phoneE164?: string; deletedAt?: null } }) => {
        const phone = args.where.phoneE164;
        const users = store.users.filter((u) => {
          if (phone && u.phoneE164 !== phone) {
            return false;
          }
          if (args.where.deletedAt === null && u.deletedAt) {
            return false;
          }
          return true;
        });
        return users[0] ?? null;
      },
      create: async (args: { data: Record<string, unknown> }) => {
        const duplicate = store.users.some(
          (u) => u.phoneE164 === args.data.phoneE164 && !u.deletedAt,
        );
        if (duplicate) {
          const err = new Error('Unique constraint') as Error & { code: string };
          err.code = 'P2002';
          throw Object.assign(new Error('Unique constraint'), {
            name: 'PrismaClientKnownRequestError',
            code: 'P2002',
          });
        }
        const user: MockUser = {
          id: 'new-user-uuid',
          phoneE164: args.data.phoneE164 as string,
          email: null,
          fullName: null,
          status: args.data.status as OrganizationUserStatus,
          phoneVerifiedAt: args.data.phoneVerifiedAt as Date,
          lastLoginAt: null,
          passwordLockedUntil: null,
          deletedAt: null,
          createdAt: new Date('2026-10-05T00:00:00.000Z'),
          isDeveloperAccount: args.data.isDeveloperAccount as boolean,
        };
        store.users.push(user);
        return { ...user };
      },
      update: async (args: {
        where: { id: string };
        data: Record<string, unknown>;
      }) => {
        const user = store.users.find((u) => u.id === args.where.id);
        assert.ok(user);
        if (args.data.status) {
          user.status = args.data.status as OrganizationUserStatus;
        }
        if (args.data.phoneVerifiedAt) {
          user.phoneVerifiedAt = args.data.phoneVerifiedAt as Date;
        }
        if (args.data.lastLoginAt) {
          user.lastLoginAt = args.data.lastLoginAt as Date;
        }
        return { ...user };
      },
    },
    userRole: {
      findMany: async (args: { where: { userId: string } }) =>
        store.userRoles
          .filter((ur) => ur.userId === args.where.userId)
          .map((ur) => ({ role: { key: ur.roleKey } })),
      create: async (args: { data: { userId: string; roleId: string } }) => {
        const roleKey =
          args.data.roleId === CUSTOMER_ROLE_ID ? 'CUSTOMER' : 'EMPLOYEE';
        store.userRoles.push({ userId: args.data.userId, roleKey });
        return {};
      },
    },
    role: {
      findUnique: async (args: { where: { key: string } }) => {
        if (args.where.key === 'CUSTOMER') {
          return { id: CUSTOMER_ROLE_ID };
        }
        if (args.where.key === 'EMPLOYEE') {
          return { id: EMPLOYEE_ROLE_ID };
        }
        return null;
      },
    },
    refreshToken: {
      create: async (args: { data: Record<string, unknown> }) => {
        store.refreshCreates.push(args.data);
        return { id: 'refresh-row-uuid' };
      },
    },
    customerMembership: {
      findUnique: async (args: { where: { customerUserId?: string } }) => {
        if (args.where.customerUserId) {
          return (
            store.memberships.find((m) => m.customerUserId === args.where.customerUserId) ??
            null
          );
        }
        return null;
      },
      create: async (args: {
        data: { customerUserId: string; membershipToken: string; tokenHash: string };
      }) => {
        store.memberships.push({
          customerUserId: args.data.customerUserId,
          membershipToken: args.data.membershipToken,
        });
        return {
          id: 'membership-uuid',
          issuedAt: new Date('2026-10-05T00:30:00.000Z'),
          ...args.data,
        };
      },
    },
  };

  const prisma = {
    $transaction: async (fn: (client: typeof tx) => Promise<unknown>) => {
      store.transactionCalls += 1;
      const { transactionCalls, ...snapshot } = structuredClone(store);
      try {
        return await fn(tx);
      } catch (error) {
        // Roll back like PostgreSQL, so writes made before a throw are lost.
        Object.assign(store, snapshot);
        throw error;
      }
    },
  } as unknown as OrganizationPrismaClient;

  return { prisma, store };
}

const baseInput = {
  organizationId: 'org-platform-uuid',
  organizationSlug: 'dan-cafe',
  challengeIdRaw: '550e8400-e29b-41d4-a716-446655440000',
  otpRaw: '123456',
  ipAddress: '203.0.113.10',
  userAgent: 'flutter-test',
  now: new Date('2026-10-05T00:30:00.000Z'),
};

describe('verifyCustomerOtp', () => {
  const envBackup = { ...process.env };

  beforeEach(() => {
    process.env = { ...envBackup };
    process.env.OTP_PEPPER = PEPPER;
    process.env.ORG_JWT_SECRET = JWT_SECRET;
    process.env.NODE_ENV = 'test';
  });

  afterEach(() => {
    process.env = envBackup;
  });

  it('registers new customer on valid OTP', async () => {
    const { prisma, store } = createVerifyMockPrisma();
    const result = await verifyCustomerOtp({
      ...baseInput,
      organizationPrisma: prisma,
    });

    assert.equal(result.flow, 'registration');
    assert.equal(result.user.phoneE164, '+966501234567');
    assert.equal(result.user.status, OrganizationUserStatus.ACTIVE);
    assert.deepEqual(result.roles, ['CUSTOMER']);
    assert.equal(store.users.length, 1);
    assert.ok(store.challenge.consumed_at);
    assert.equal(store.refreshCreates.length, 1);
    assert.equal(store.refreshCreates[0]?.authMethod, RefreshTokenAuthMethod.OTP);
    assert.equal(store.memberships.length, 1);
    assert.ok(store.memberships[0]?.membershipToken.startsWith('DC1.'));
  });

  it('logs in existing ACTIVE customer', async () => {
    const { prisma, store } = createVerifyMockPrisma();
    store.users.push({
      id: 'existing-user-uuid',
      phoneE164: '+966501234567',
      email: null,
      fullName: 'Sara',
      status: OrganizationUserStatus.ACTIVE,
      phoneVerifiedAt: new Date('2026-01-01T00:00:00.000Z'),
      lastLoginAt: null,
      passwordLockedUntil: null,
      deletedAt: null,
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      isDeveloperAccount: false,
    });
    store.userRoles.push({ userId: 'existing-user-uuid', roleKey: 'CUSTOMER' });

    const result = await verifyCustomerOtp({
      ...baseInput,
      organizationPrisma: prisma,
    });

    assert.equal(result.flow, 'login');
    assert.equal(result.user.id, 'existing-user-uuid');
    assert.ok(store.users[0]?.lastLoginAt);
    assert.equal(store.memberships.length, 0);
  });

  it('promotes PENDING_VERIFICATION to ACTIVE on login', async () => {
    const { prisma, store } = createVerifyMockPrisma();
    store.users.push({
      id: 'pending-user-uuid',
      phoneE164: '+966501234567',
      email: null,
      fullName: null,
      status: OrganizationUserStatus.PENDING_VERIFICATION,
      phoneVerifiedAt: null,
      lastLoginAt: null,
      passwordLockedUntil: null,
      deletedAt: null,
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      isDeveloperAccount: false,
    });
    store.userRoles.push({ userId: 'pending-user-uuid', roleKey: 'CUSTOMER' });

    const result = await verifyCustomerOtp({
      ...baseInput,
      organizationPrisma: prisma,
    });

    assert.equal(result.flow, 'login');
    assert.equal(result.user.status, OrganizationUserStatus.ACTIVE);
    assert.ok(store.users[0]?.phoneVerifiedAt);
  });

  it('increments attempt_count on wrong OTP', async () => {
    const { prisma, store } = createVerifyMockPrisma();

    await assert.rejects(
      () =>
        verifyCustomerOtp({
          ...baseInput,
          otpRaw: '000000',
          organizationPrisma: prisma,
        }),
      (error: unknown) => {
        assert.ok(error instanceof AuthError);
        assert.equal(error.code, 'AUTH_OTP_INVALID');
        assert.equal(error.statusCode, 401);
        return true;
      },
    );

    assert.equal(store.challenge.attempt_count, 1);
    assert.equal(store.challenge.consumed_at, null);
    assert.equal(store.users.length, 0);
  });

  it('locks the challenge after five wrong codes, even for the correct code', async () => {
    const { prisma, store } = createVerifyMockPrisma();
    const attempt = (otpRaw: string) =>
      verifyCustomerOtp({ ...baseInput, otpRaw, organizationPrisma: prisma });
    const hasCode = (code: string) => (error: unknown) =>
      error instanceof AuthError && error.code === code;

    for (let i = 0; i < 5; i += 1) {
      await assert.rejects(() => attempt('000000'), hasCode('AUTH_OTP_INVALID'));
    }
    assert.equal(store.challenge.attempt_count, 5);
    await assert.rejects(() => attempt('123456'), hasCode('AUTH_OTP_MAX_ATTEMPTS'));
    assert.equal(store.refreshCreates.length, 0);
  });

  it('refuses a developer challenge whose entry was deleted', async () => {
    process.env.DEVELOPER_OTP_ENABLED = 'true';
    const { prisma, store } = createVerifyMockPrisma({ delivery_channel: 'DEVELOPER' });
    await assert.rejects(
      () => verifyCustomerOtp({ ...baseInput, organizationPrisma: prisma }),
      (error: unknown) => error instanceof AuthError && error.code === 'AUTH_ACCOUNT_NOT_AVAILABLE',
    );
    assert.equal(store.users.length + store.refreshCreates.length, 0);
  });

  it('never lets an SMS code open a developer account', async () => {
    const { prisma, store } = createVerifyMockPrisma();
    store.users.push({
      id: 'developer-user',
      phoneE164: '+966501234567',
      email: null,
      fullName: null,
      status: OrganizationUserStatus.ACTIVE,
      phoneVerifiedAt: null,
      lastLoginAt: null,
      passwordLockedUntil: null,
      deletedAt: null,
      createdAt: new Date(),
      isDeveloperAccount: true,
    });
    store.userRoles.push({ userId: 'developer-user', roleKey: 'CUSTOMER' });
    await assert.rejects(
      () => verifyCustomerOtp({ ...baseInput, organizationPrisma: prisma }),
      (error: unknown) => error instanceof AuthError && error.code === 'AUTH_ACCOUNT_NOT_AVAILABLE',
    );
    assert.equal(store.refreshCreates.length, 0);
  });

  it('rejects when max attempts already reached', async () => {
    const { prisma } = createVerifyMockPrisma({
      attempt_count: 5,
      max_attempts: 5,
    });

    await assert.rejects(
      () =>
        verifyCustomerOtp({
          ...baseInput,
          organizationPrisma: prisma,
        }),
      (error: unknown) => {
        assert.ok(error instanceof AuthError);
        assert.equal(error.code, 'AUTH_OTP_MAX_ATTEMPTS');
        assert.equal(error.statusCode, 429);
        return true;
      },
    );
  });

  it('rejects expired challenge', async () => {
    const { prisma } = createVerifyMockPrisma({
      expires_at: new Date('2026-10-04T00:00:00.000Z'),
    });

    await assert.rejects(
      () =>
        verifyCustomerOtp({
          ...baseInput,
          organizationPrisma: prisma,
        }),
      (error: unknown) => {
        assert.ok(error instanceof AuthError);
        assert.equal(error.code, 'AUTH_OTP_EXPIRED');
        return true;
      },
    );
  });

  it('rejects replay of consumed challenge', async () => {
    const { prisma } = createVerifyMockPrisma({
      consumed_at: new Date('2026-10-05T00:00:00.000Z'),
    });

    await assert.rejects(
      () =>
        verifyCustomerOtp({
          ...baseInput,
          organizationPrisma: prisma,
        }),
      (error: unknown) => {
        assert.ok(error instanceof AuthError);
        assert.equal(error.code, 'AUTH_OTP_ALREADY_USED');
        return true;
      },
    );
  });

  it('rejects optional phone mismatch', async () => {
    const { prisma } = createVerifyMockPrisma();

    await assert.rejects(
      () =>
        verifyCustomerOtp({
          ...baseInput,
          phoneRaw: '+966509999999',
          organizationPrisma: prisma,
        }),
      (error: unknown) => {
        assert.ok(error instanceof AuthError);
        assert.equal(error.code, 'AUTH_PHONE_MISMATCH');
        return true;
      },
    );
  });

  it('rejects DISABLED user', async () => {
    const { prisma, store } = createVerifyMockPrisma();
    store.users.push({
      id: 'disabled-user',
      phoneE164: '+966501234567',
      email: null,
      fullName: null,
      status: OrganizationUserStatus.DISABLED,
      phoneVerifiedAt: null,
      lastLoginAt: null,
      passwordLockedUntil: null,
      deletedAt: null,
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      isDeveloperAccount: false,
    });
    store.userRoles.push({ userId: 'disabled-user', roleKey: 'CUSTOMER' });

    await assert.rejects(
      () =>
        verifyCustomerOtp({
          ...baseInput,
          organizationPrisma: prisma,
        }),
      (error: unknown) => {
        assert.ok(error instanceof AuthError);
        assert.equal(error.code, 'AUTH_ACCOUNT_DISABLED');
        return true;
      },
    );
  });

  it('rejects LOCKED user', async () => {
    const { prisma, store } = createVerifyMockPrisma();
    store.users.push({
      id: 'locked-user',
      phoneE164: '+966501234567',
      email: null,
      fullName: null,
      status: OrganizationUserStatus.LOCKED,
      phoneVerifiedAt: null,
      lastLoginAt: null,
      passwordLockedUntil: null,
      deletedAt: null,
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      isDeveloperAccount: false,
    });
    store.userRoles.push({ userId: 'locked-user', roleKey: 'CUSTOMER' });

    await assert.rejects(
      () =>
        verifyCustomerOtp({
          ...baseInput,
          organizationPrisma: prisma,
        }),
      (error: unknown) => {
        assert.ok(error instanceof AuthError);
        assert.equal(error.code, 'AUTH_ACCOUNT_LOCKED');
        return true;
      },
    );
  });

  it('rejects soft-deleted account', async () => {
    const { prisma, store } = createVerifyMockPrisma();
    store.users.push({
      id: 'deleted-user',
      phoneE164: '+966501234567',
      email: null,
      fullName: null,
      status: OrganizationUserStatus.ACTIVE,
      phoneVerifiedAt: null,
      lastLoginAt: null,
      passwordLockedUntil: null,
      deletedAt: new Date('2026-09-01T00:00:00.000Z'),
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      isDeveloperAccount: false,
    });

    await assert.rejects(
      () =>
        verifyCustomerOtp({
          ...baseInput,
          organizationPrisma: prisma,
        }),
      (error: unknown) => {
        assert.ok(error instanceof AuthError);
        assert.equal(error.code, 'AUTH_ACCOUNT_NOT_AVAILABLE');
        return true;
      },
    );
  });

  it('denies staff-only user without CUSTOMER role', async () => {
    const { prisma, store } = createVerifyMockPrisma();
    store.users.push({
      id: 'staff-user',
      phoneE164: '+966501234567',
      email: 'staff@dan-cafe.local',
      fullName: 'Staff',
      status: OrganizationUserStatus.ACTIVE,
      phoneVerifiedAt: null,
      lastLoginAt: null,
      passwordLockedUntil: null,
      deletedAt: null,
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      isDeveloperAccount: false,
    });
    store.userRoles.push({ userId: 'staff-user', roleKey: 'EMPLOYEE' });

    await assert.rejects(
      () =>
        verifyCustomerOtp({
          ...baseInput,
          organizationPrisma: prisma,
        }),
      (error: unknown) => {
        assert.ok(error instanceof AuthError);
        assert.equal(error.code, 'AUTH_CUSTOMER_ACCESS_DENIED');
        return true;
      },
    );
  });

  it('returns 404 for missing challenge', async () => {
    const { prisma, store } = createVerifyMockPrisma();
    const tx = {
      $queryRaw: async () => [] as ChallengeRow[],
      otpChallenge: { update: async () => ({}) },
      organizationUser: { findFirst: async () => null, create: async () => ({}), update: async () => ({}) },
      userRole: { findMany: async () => [], create: async () => ({}) },
      role: { findUnique: async () => ({ id: CUSTOMER_ROLE_ID }) },
      refreshToken: { create: async () => ({}) },
    };
    (prisma as unknown as { $transaction: (fn: (c: typeof tx) => Promise<unknown>) => Promise<unknown> }).$transaction =
      async (fn) => fn(tx);

    await assert.rejects(
      () =>
        verifyCustomerOtp({
          ...baseInput,
          organizationPrisma: prisma,
        }),
      (error: unknown) => {
        assert.ok(error instanceof AuthError);
        assert.equal(error.code, 'AUTH_CHALLENGE_NOT_FOUND');
        assert.equal(error.statusCode, 404);
        return true;
      },
    );

    assert.equal(store.users.length, 0);
  });

  it('handles concurrent registration race via unique violation retry', async () => {
    const { prisma, store } = createVerifyMockPrisma();
    const racedUser: MockUser = {
      id: 'race-user',
      phoneE164: '+966501234567',
      email: null,
      fullName: null,
      status: OrganizationUserStatus.ACTIVE,
      phoneVerifiedAt: new Date('2026-01-01T00:00:00.000Z'),
      lastLoginAt: null,
      passwordLockedUntil: null,
      deletedAt: null,
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      isDeveloperAccount: false,
    };
    store.userRoles.push({ userId: 'race-user', roleKey: 'CUSTOMER' });

    let createCalls = 0;
    let findCalls = 0;
    const raceTx = {
      $queryRaw: async () => [{ ...store.challenge }],
      otpChallenge: {
        update: async (args: { data: { consumedAt?: Date; attemptCount?: number } }) => {
          if (args.data.consumedAt) {
            store.challenge.consumed_at = args.data.consumedAt;
          }
        },
      },
      organizationUser: {
        findFirst: async (args: { where: { phoneE164?: string; deletedAt?: null } }) => {
          findCalls += 1;
          if (findCalls === 1) {
            return null;
          }
          if (args.where.deletedAt === null) {
            return { ...racedUser };
          }
          return null;
        },
        create: async () => {
          createCalls += 1;
          throw Object.assign(new Error('Unique'), { code: 'P2002' });
        },
        update: async (args: { where: { id: string }; data: Record<string, unknown> }) => {
          if (args.data.lastLoginAt) {
            racedUser.lastLoginAt = args.data.lastLoginAt as Date;
          }
          return { ...racedUser };
        },
      },
      userRole: {
        findMany: async (args: { where: { userId: string } }) =>
          store.userRoles
            .filter((ur) => ur.userId === args.where.userId)
            .map((ur) => ({ role: { key: ur.roleKey } })),
        create: async () => ({}),
      },
      role: { findUnique: async () => ({ id: CUSTOMER_ROLE_ID }) },
      refreshToken: {
        create: async (args: { data: Record<string, unknown> }) => {
          store.refreshCreates.push(args.data);
          return {};
        },
      },
    };
    (prisma as unknown as { $transaction: (fn: (c: typeof raceTx) => Promise<unknown>) => Promise<unknown> }).$transaction =
      async (fn) => fn(raceTx);

    const result = await verifyCustomerOtp({
      ...baseInput,
      organizationPrisma: prisma,
    });

    assert.equal(createCalls, 1);
    assert.equal(result.flow, 'login');
    assert.equal(result.user.id, 'race-user');
  });

  it('issues JWT with organization claims and stores refresh hash only', async () => {
    const { prisma, store } = createVerifyMockPrisma();
    const result = await verifyCustomerOtp({
      ...baseInput,
      organizationPrisma: prisma,
    });

    const decoded = jwt.verify(result.accessToken, JWT_SECRET, {
      issuer: getOrgJwtIssuer(),
      audience: getOrgJwtAudience(),
    }) as jwt.JwtPayload;

    assert.equal(decoded.sub, result.user.id);
    assert.equal(decoded.organizationId, baseInput.organizationId);
    assert.equal(decoded.organizationSlug, baseInput.organizationSlug);
    assert.deepEqual(decoded.roles, ['CUSTOMER']);
    assert.equal(result.accessTokenExpiresIn, 900);

    const storedHash = store.refreshCreates[0]?.tokenHash as string;
    assert.ok(storedHash);
    assert.notEqual(storedHash, result.refreshToken);
    assert.equal(storedHash, hashRefreshToken(result.refreshToken));
  });

  it('uses tenant organizationPrisma via transaction', async () => {
    const { prisma, store } = createVerifyMockPrisma();
    await verifyCustomerOtp({
      ...baseInput,
      organizationPrisma: prisma,
    });
    assert.equal(store.transactionCalls, 1);
  });

  it('consumed challenge blocks second successful verify in sequence', async () => {
    const { prisma } = createVerifyMockPrisma();
    await verifyCustomerOtp({
      ...baseInput,
      organizationPrisma: prisma,
    });

    await assert.rejects(
      () =>
        verifyCustomerOtp({
          ...baseInput,
          organizationPrisma: prisma,
        }),
      (error: unknown) => {
        assert.ok(error instanceof AuthError);
        assert.equal(error.code, 'AUTH_OTP_ALREADY_USED');
        return true;
      },
    );
  });
});
