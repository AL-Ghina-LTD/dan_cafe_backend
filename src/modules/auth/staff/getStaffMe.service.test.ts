import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';
import { OrganizationUserStatus } from '@prisma/client-organization';

import { AuthError } from '../errors';
import { getStaffMe } from './getStaffMe.service';

const USER_ID = '22222222-2222-4222-8222-222222222222';
const BRANCH_ID = '33333333-3333-4333-8333-333333333333';

describe('getStaffMe', () => {
  it('returns DB roles and assigned branches for MANAGER', async () => {
    const store = {
      roles: ['MANAGER'],
      user: {
        id: USER_ID,
        email: 'manager@example.com',
        fullName: 'Manager',
        status: OrganizationUserStatus.ACTIVE,
        deletedAt: null,
        passwordLockedUntil: null,
      },
      assignments: [
        {
          branch: {
            id: BRANCH_ID,
            code: 'DEV-SAMPLE-01',
            nameEn: 'Branch EN',
            nameAr: 'Branch AR',
          },
        },
      ],
    };

    const tx = {
      organizationUser: {
        findFirst: async () => store.user,
      },
      userRole: {
        findMany: async () => store.roles.map((key) => ({ role: { key } })),
      },
    };

    const prisma = {
      $transaction: async (fn: (c: typeof tx) => Promise<unknown>) => fn(tx),
      staffBranchAssignment: {
        findMany: async () => store.assignments,
      },
    } as unknown as OrganizationPrismaClient;

    const result = await getStaffMe({ organizationPrisma: prisma, userId: USER_ID });
    assert.deepEqual(result.roles, ['MANAGER']);
    assert.equal(result.branches.length, 1);
    assert.equal(result.branches[0]?.code, 'DEV-SAMPLE-01');
    assert.equal(result.user.email, 'manager@example.com');
  });

  it('returns empty branches for ADMIN', async () => {
    const store = {
      roles: ['ADMIN'],
      user: {
        id: USER_ID,
        email: 'admin@example.com',
        fullName: 'Admin',
        status: OrganizationUserStatus.ACTIVE,
        deletedAt: null,
        passwordLockedUntil: null,
      },
      assignments: [] as unknown[],
    };

    const tx = {
      organizationUser: { findFirst: async () => store.user },
      userRole: { findMany: async () => store.roles.map((key) => ({ role: { key } })) },
    };

    const prisma = {
      $transaction: async (fn: (c: typeof tx) => Promise<unknown>) => fn(tx),
      staffBranchAssignment: { findMany: async () => store.assignments },
    } as unknown as OrganizationPrismaClient;

    const result = await getStaffMe({ organizationPrisma: prisma, userId: USER_ID });
    assert.deepEqual(result.roles, ['ADMIN']);
    assert.deepEqual(result.branches, []);
  });

  it('denies CUSTOMER-only user', async () => {
    const store = {
      roles: ['CUSTOMER'],
      user: {
        id: USER_ID,
        email: null,
        fullName: null,
        status: OrganizationUserStatus.ACTIVE,
        deletedAt: null,
        passwordLockedUntil: null,
      },
    };

    const tx = {
      organizationUser: { findFirst: async () => store.user },
      userRole: { findMany: async () => store.roles.map((key) => ({ role: { key } })) },
    };

    const prisma = {
      $transaction: async (fn: (c: typeof tx) => Promise<unknown>) => fn(tx),
      staffBranchAssignment: { findMany: async () => [] },
    } as unknown as OrganizationPrismaClient;

    await assert.rejects(
      () => getStaffMe({ organizationPrisma: prisma, userId: USER_ID }),
      (error: unknown) => {
        assert.ok(error instanceof AuthError);
        assert.equal(error.code, 'AUTH_STAFF_ACCESS_DENIED');
        return true;
      },
    );
  });
});
