import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';
import { OrganizationUserStatus } from '@prisma/client-organization';

import { AuthError } from '../errors';
import { getCustomerMe } from './getMe.service';

const USER_ID = '22222222-2222-4222-8222-222222222222';

function createMockPrisma(options?: {
  status?: OrganizationUserStatus;
  deletedAt?: Date | null;
  roles?: string[];
}): OrganizationPrismaClient {
  const status = options?.status ?? OrganizationUserStatus.ACTIVE;
  const deletedAt = options?.deletedAt ?? null;
  const roles = options?.roles ?? ['CUSTOMER'];

  const tx = {
    organizationUser: {
      findFirst: async () => ({
        id: USER_ID,
        phoneE164: '+966501234567',
        email: null,
        fullName: 'Sara',
        status,
        deletedAt,
        passwordLockedUntil: null,
        phoneVerifiedAt: new Date('2026-10-01T00:00:00.000Z'),
      }),
    },
    userRole: {
      findMany: async () => roles.map((key) => ({ role: { key } })),
    },
  };

  return {
    $transaction: async (fn: (client: typeof tx) => Promise<unknown>) => fn(tx),
  } as unknown as OrganizationPrismaClient;
}

describe('getCustomerMe', () => {
  it('returns safe user profile and DB roles', async () => {
    const result = await getCustomerMe({
      organizationPrisma: createMockPrisma(),
      userId: USER_ID,
    });
    assert.equal(result.user.id, USER_ID);
    assert.equal(result.user.phoneE164, '+966501234567');
    assert.equal(result.user.status, OrganizationUserStatus.ACTIVE);
    assert.equal(result.user.phoneVerifiedAt, '2026-10-01T00:00:00.000Z');
    assert.deepEqual(result.roles, ['CUSTOMER']);
  });

  it('rejects staff-only account', async () => {
    await assert.rejects(
      () =>
        getCustomerMe({
          organizationPrisma: createMockPrisma({ roles: ['EMPLOYEE'] }),
          userId: USER_ID,
        }),
      (error: unknown) => {
        assert.ok(error instanceof AuthError);
        assert.equal(error.code, 'AUTH_CUSTOMER_ACCESS_DENIED');
        return true;
      },
    );
  });

  it('rejects disabled account', async () => {
    await assert.rejects(
      () =>
        getCustomerMe({
          organizationPrisma: createMockPrisma({
            status: OrganizationUserStatus.DISABLED,
          }),
          userId: USER_ID,
        }),
      (error: unknown) => {
        assert.ok(error instanceof AuthError);
        assert.equal(error.code, 'AUTH_ACCOUNT_DISABLED');
        return true;
      },
    );
  });
});
