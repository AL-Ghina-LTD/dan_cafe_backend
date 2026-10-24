import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';
import { OrganizationUserStatus } from '@prisma/client-organization';

import { AuthError } from '../auth/errors';
import { requireOrganizationAdminRoles } from '../../middleware/authorization/loadStaffAuthorization';
import { requireRoleMiddleware } from '../../middleware/authorization/staffAuthorization.middleware';
import { ORGANIZATION_ROLE_KEYS } from '../auth/roles/organizationRoleKeys';
import {
  attachCupMockToTx,
  defaultCupEnabledSettings,
  type CupMockState,
} from '../cupRewards/cupRewardTestMock';
import { BUSINESS_CONFIG_KEYS } from '../businessConfig/registry';
import { getSurfaceOpenApiDocument } from '../../swagger/openApiSurfaces';
import {
  createCustomerMembershipForUser,
  ensureCustomerMembership,
} from './createCustomerMembership.service';
import { getCustomerMembershipForUser } from './getCustomerMembership.service';
import { lookupMembershipByToken } from './lookupMembershipByToken.service';
import { MEMBERSHIP_TOKEN_PREFIX, generateMembershipToken } from './membershipToken';
import { MembershipError } from './errors';

type MembershipRow = {
  id: string;
  customerUserId: string;
  membershipToken: string;
  tokenHash: string;
  issuedAt: Date;
};

type UserRow = {
  id: string;
  phoneE164: string | null;
  email: string | null;
  fullName: string | null;
  status: OrganizationUserStatus;
  deletedAt: Date | null;
};

type MockState = {
  users: UserRow[];
  memberships: MembershipRow[];
  roles: Map<string, string[]>;
};

function buildMockPrisma(initial?: Partial<MockState>) {
  const state: MockState = {
    users: initial?.users ?? [],
    memberships: initial?.memberships ?? [],
    roles: initial?.roles ?? new Map(),
  };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const client: any = {
    organizationUser: {
      findFirst: async ({ where }: { where: { id?: string; deletedAt?: null } }) => {
        return (
          state.users.find((u) => {
            if (where.id && u.id !== where.id) return false;
            if (where.deletedAt === null && u.deletedAt) return false;
            return true;
          }) ?? null
        );
      },
      findMany: async ({
        where,
      }: {
        where?: { deletedAt?: null; userRoles?: { some: { roleId: string } } };
      }) => {
        return state.users.filter((u) => !u.deletedAt);
      },
    },
    role: {
      findUnique: async ({ where }: { where: { key: string } }) =>
        where.key === ORGANIZATION_ROLE_KEYS.CUSTOMER ? { id: 'role-customer' } : null,
    },
    customerMembership: {
      findUnique: async ({
        where,
      }: {
        where: { customerUserId?: string; tokenHash?: string };
      }) => {
        if (where.customerUserId) {
          return (
            state.memberships.find((m) => m.customerUserId === where.customerUserId) ?? null
          );
        }
        if (where.tokenHash) {
          const row = state.memberships.find((m) => m.tokenHash === where.tokenHash);
          if (!row) return null;
          const customer = state.users.find((u) => u.id === row.customerUserId);
          return {
            ...row,
            customer: customer ?? {
              fullName: null,
              phoneE164: null,
              status: OrganizationUserStatus.ACTIVE,
              deletedAt: null,
            },
          };
        }
        return null;
      },
      create: async ({
        data,
      }: {
        data: {
          id: string;
          customerUserId: string;
          membershipToken: string;
          tokenHash: string;
          issuedAt: Date;
        };
      }) => {
        if (state.memberships.some((m) => m.customerUserId === data.customerUserId)) {
          const err = new Error('unique') as Error & { code: string };
          err.code = 'P2002';
          throw err;
        }
        if (state.memberships.some((m) => m.tokenHash === data.tokenHash)) {
          const err = new Error('unique') as Error & { code: string };
          err.code = 'P2002';
          throw err;
        }
        const row = { ...data };
        state.memberships.push(row);
        return row;
      },
    },
    customerLoyaltyWallet: {
      findUnique: async () => null,
    },
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn(client),
    __state: state,
  };

  const cupSettings = defaultCupEnabledSettings();
  cupSettings.set(BUSINESS_CONFIG_KEYS.CUPS_ENABLED, { valueJson: false });
  const cupState: CupMockState = {
    settings: cupSettings,
    accounts: [],
    transactions: [],
  };
  attachCupMockToTx(client, cupState);

  return client as unknown as OrganizationPrismaClient & { __state: MockState };
}

describe('membership L3', () => {
  it('generates DC1 token with 128-bit body and no PII', () => {
    const token = generateMembershipToken();
    assert.ok(token.startsWith(MEMBERSHIP_TOKEN_PREFIX));
    const body = token.slice(MEMBERSHIP_TOKEN_PREFIX.length);
    assert.equal(body.length, 22);
    assert.ok(!token.includes('@'));
  });

  it('new customer gets membership via createCustomerMembershipForUser', async () => {
    const prisma = buildMockPrisma({
      users: [
        {
          id: 'cust-1',
          phoneE164: '+966501234567',
          email: null,
          fullName: 'Sara',
          status: OrganizationUserStatus.ACTIVE,
          deletedAt: null,
        },
      ],
    });

    const row = await prisma.$transaction(async (tx) =>
      createCustomerMembershipForUser(tx as never, 'cust-1', new Date('2026-10-20T00:00:00.000Z')),
    );

    assert.ok(row.membershipToken.startsWith(MEMBERSHIP_TOKEN_PREFIX));
    assert.equal(prisma.__state.memberships.length, 1);
    assert.equal(prisma.__state.memberships[0]?.customerUserId, 'cust-1');
  });

  it('ensureCustomerMembership is idempotent', async () => {
    const prisma = buildMockPrisma({
      users: [
        {
          id: 'cust-2',
          phoneE164: '+966501234567',
          email: null,
          fullName: null,
          status: OrganizationUserStatus.ACTIVE,
          deletedAt: null,
        },
      ],
    });

    const first = await ensureCustomerMembership(prisma, 'cust-2');
    const second = await ensureCustomerMembership(prisma, 'cust-2');
    assert.equal(first.membershipToken, second.membershipToken);
    assert.equal(prisma.__state.memberships.length, 1);
  });

  it('customer GET own membership succeeds', async () => {
    const token = generateMembershipToken();
    const prisma = buildMockPrisma({
      users: [
        {
          id: 'cust-3',
          phoneE164: '+966501234567',
          email: null,
          fullName: 'Ali',
          status: OrganizationUserStatus.ACTIVE,
          deletedAt: null,
        },
      ],
      memberships: [
        {
          id: 'm-1',
          customerUserId: 'cust-3',
          membershipToken: token,
          tokenHash: 'abc',
          issuedAt: new Date('2026-01-01T00:00:00.000Z'),
        },
      ],
    });

    const result = await getCustomerMembershipForUser({
      organizationPrisma: prisma,
      customerUserId: 'cust-3',
    });
    assert.equal(result.membershipToken, token);
    assert.equal(result.displayName, 'Ali');
  });

  it('lookup returns masked phone and no raw token', async () => {
    const token = generateMembershipToken();
    const { hashMembershipToken } = await import('./membershipToken');
    const prisma = buildMockPrisma({
      users: [
        {
          id: 'cust-4',
          phoneE164: '+966501234567',
          email: 'a@b.com',
          fullName: 'Noura',
          status: OrganizationUserStatus.ACTIVE,
          deletedAt: null,
        },
      ],
      memberships: [
        {
          id: 'm-2',
          customerUserId: 'cust-4',
          membershipToken: token,
          tokenHash: hashMembershipToken(token),
          issuedAt: new Date('2026-02-01T00:00:00.000Z'),
        },
      ],
    });

    const result = await lookupMembershipByToken({
      organizationPrisma: prisma,
      membershipTokenRaw: token,
    });

    assert.equal(result.displayName, 'Noura');
    assert.equal(result.maskedPhone, '*** *** 4567');
    assert.equal(result.membershipStatus, 'ACTIVE');
    assert.equal(result.pointsBalance, 0);
    assert.ok(!('membershipToken' in result));
    assert.ok(!('tokenHash' in result));
  });

  it('invalid token yields MEMBERSHIP_INVALID', async () => {
    const prisma = buildMockPrisma();
    await assert.rejects(
      () =>
        lookupMembershipByToken({
          organizationPrisma: prisma,
          membershipTokenRaw: 'bad-token',
        }),
      (e: unknown) => e instanceof MembershipError && e.code === 'MEMBERSHIP_INVALID',
    );
  });

  it('unknown token yields MEMBERSHIP_NOT_FOUND', async () => {
    const prisma = buildMockPrisma();
    await assert.rejects(
      () =>
        lookupMembershipByToken({
          organizationPrisma: prisma,
          membershipTokenRaw: generateMembershipToken(),
        }),
      (e: unknown) => e instanceof MembershipError && e.code === 'MEMBERSHIP_NOT_FOUND',
    );
  });

  it('staff role gates: ADMIN/MANAGER/EMPLOYEE allowed at middleware factory', () => {
    assert.equal(typeof requireRoleMiddleware('ADMIN', 'MANAGER', 'EMPLOYEE'), 'function');
  });

  it('CUSTOMER forbidden at admin gate', () => {
    assert.throws(
      () => requireOrganizationAdminRoles(['CUSTOMER']),
      (e: unknown) => e instanceof AuthError && e.code === 'AUTH_FORBIDDEN',
    );
  });

  it('customer Swagger has membership GET and excludes ERP lookup', () => {
    const doc = getSurfaceOpenApiDocument('customer');
    const paths = Object.keys(doc.paths);
    assert.ok(paths.includes('/api/membership'));
    assert.ok(!paths.includes('/api/admin/membership/lookup'));
  });

  it('ERP Swagger contains lookup and excludes customer membership GET', () => {
    const doc = getSurfaceOpenApiDocument('erp');
    const paths = Object.keys(doc.paths);
    assert.ok(paths.includes('/api/admin/membership/lookup'));
    assert.ok(!paths.includes('/api/membership'));
  });
});
