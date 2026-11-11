import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { describe, it } from 'node:test';

import {
  CustomerDeviceLocale,
  CustomerDevicePlatform,
  OrganizationUserStatus,
  type PrismaClient as OrganizationPrismaClient,
} from '@prisma/client-organization';

import { AuthError } from '../auth/errors';
import { logoutCustomerSession } from '../auth/token/logout.service';
import { hashRefreshToken } from '../auth/refresh/generateRefreshToken';
import { getSurfaceOpenApiDocument } from '../../swagger/openApiSurfaces';
import { registerCustomerDeviceToken } from './registerCustomerDeviceToken.service';
import { revokeCustomerDeviceToken } from './revokeCustomerDeviceToken.service';

const USER_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const USER_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const INSTALL_A = 'install-device-a-001';
const INSTALL_B = 'install-device-b-002';
const TOKEN_A = 'fcm-test-token-aaaaaaaaaaaaaaaaaaaaaaaa';
const TOKEN_B = 'fcm-test-token-bbbbbbbbbbbbbbbbbbbbbbbb';
const TOKEN_A2 = 'fcm-test-token-aaaaaaaaaaaaaaaaaaaaaaa2';
const NOW = new Date('2026-11-08T12:00:00.000Z');

type DeviceRow = {
  id: string;
  customerUserId: string;
  fcmToken: string;
  installationId: string;
  platform: CustomerDevicePlatform;
  appVersion: string | null;
  locale: CustomerDeviceLocale;
  lastSeenAt: Date;
  revokedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

function isActiveRow(row: DeviceRow): boolean {
  return row.revokedAt == null;
}

function activeFcmConflict(rows: DeviceRow[], fcmToken: string, excludeId?: string): DeviceRow | undefined {
  return rows.find(
    (r) => r.fcmToken === fcmToken && isActiveRow(r) && r.id !== excludeId,
  );
}

function createMockPrisma(initial: DeviceRow[] = []): OrganizationPrismaClient {
  const rows = [...initial];

  const tx = {
    organizationUser: {
      findFirst: async (args: { where: { id: string } }) => {
        const id = args.where.id;
        if (id === USER_A || id === USER_B) {
          return {
            id,
            status: OrganizationUserStatus.ACTIVE,
            deletedAt: null,
            passwordLockedUntil: null,
          };
        }
        if (id === 'disabled-user-id') {
          return {
            id,
            status: OrganizationUserStatus.DISABLED,
            deletedAt: null,
            passwordLockedUntil: null,
          };
        }
        return null;
      },
    },
    userRole: {
      findMany: async (args: { where: { userId: string } }) => {
        if (args.where.userId === USER_A || args.where.userId === USER_B) {
          return [{ role: { key: 'CUSTOMER' } }];
        }
        return [];
      },
    },
    customerDeviceToken: {
      findUnique: async (args: { where: Record<string, unknown> }) => {
        if ('customerUserId_installationId' in args.where) {
          const compound = args.where.customerUserId_installationId as {
            customerUserId: string;
            installationId: string;
          };
          return (
            rows.find(
              (r) =>
                r.customerUserId === compound.customerUserId &&
                r.installationId === compound.installationId,
            ) ?? null
          );
        }
        if ('id' in args.where) {
          return rows.find((r) => r.id === args.where.id) ?? null;
        }
        return null;
      },
      findFirst: async (args: {
        where: {
          fcmToken?: string;
          revokedAt?: null;
          id?: { not: string };
        };
      }) => {
        return (
          rows.find((r) => {
            if (args.where.fcmToken && r.fcmToken !== args.where.fcmToken) return false;
            if (args.where.revokedAt === null && !isActiveRow(r)) return false;
            if (args.where.id?.not && r.id === args.where.id.not) return false;
            return true;
          }) ?? null
        );
      },
      create: async (args: { data: Omit<DeviceRow, 'id' | 'createdAt' | 'updatedAt'> }) => {
        const conflict = activeFcmConflict(rows, args.data.fcmToken);
        if (conflict) {
          throw new Error('Unique constraint simulation: active fcm token');
        }
        const row: DeviceRow = {
          id: randomUUID(),
          createdAt: NOW,
          updatedAt: NOW,
          ...args.data,
        };
        rows.push(row);
        return row;
      },
      update: async (args: { where: { id: string }; data: Partial<DeviceRow> }) => {
        const row = rows.find((r) => r.id === args.where.id);
        if (!row) throw new Error('not found');
        if (args.data.fcmToken) {
          const conflict = activeFcmConflict(rows, args.data.fcmToken, row.id);
          if (conflict) {
            throw new Error('Unique constraint simulation: active fcm token');
          }
        }
        Object.assign(row, args.data, { updatedAt: NOW });
        return row;
      },
      updateMany: async (args: {
        where: {
          fcmToken?: string;
          revokedAt?: null;
          NOT?: { customerUserId: string; installationId: string };
        };
        data: { revokedAt: Date };
      }) => {
        let count = 0;
        for (const row of rows) {
          if (args.where.fcmToken && row.fcmToken !== args.where.fcmToken) continue;
          if (args.where.revokedAt === null && !isActiveRow(row)) continue;
          if (args.where.NOT) {
            const n = args.where.NOT;
            if (row.customerUserId === n.customerUserId && row.installationId === n.installationId) {
              continue;
            }
          }
          row.revokedAt = args.data.revokedAt;
          count += 1;
        }
        return { count };
      },
    },
  };

  return {
    $transaction: async (fn: (client: typeof tx) => Promise<unknown>) => fn(tx),
    _rows: rows,
  } as unknown as OrganizationPrismaClient & { _rows: DeviceRow[] };
}

function payload(
  overrides: Partial<{
    fcmToken: string;
    installationId: string;
    platform: CustomerDevicePlatform;
    locale: CustomerDeviceLocale;
    appVersion: string | null;
  }> = {},
) {
  return {
    fcmToken: TOKEN_A,
    installationId: INSTALL_A,
    platform: CustomerDevicePlatform.ANDROID,
    appVersion: '1.0.0',
    locale: CustomerDeviceLocale.EN,
    ...overrides,
  };
}

describe('customer device token registration', () => {
  it('registers a new device successfully', async () => {
    const prisma = createMockPrisma();
    const result = await registerCustomerDeviceToken({
      organizationPrisma: prisma,
      customerUserId: USER_A,
      payload: payload(),
      now: NOW,
    });
    assert.equal(result.created, true);
    const store = (prisma as OrganizationPrismaClient & { _rows: DeviceRow[] })._rows;
    assert.equal(store.length, 1);
    assert.equal(store[0].customerUserId, USER_A);
    assert.equal(store[0].fcmToken, TOKEN_A);
  });

  it('duplicate registration updates same installation (not created)', async () => {
    const prisma = createMockPrisma();
    await registerCustomerDeviceToken({
      organizationPrisma: prisma,
      customerUserId: USER_A,
      payload: payload(),
      now: NOW,
    });
    const result = await registerCustomerDeviceToken({
      organizationPrisma: prisma,
      customerUserId: USER_A,
      payload: payload({ appVersion: '1.0.1' }),
      now: NOW,
    });
    assert.equal(result.created, false);
    const store = (prisma as OrganizationPrismaClient & { _rows: DeviceRow[] })._rows;
    assert.equal(store.length, 1);
    assert.equal(store[0].appVersion, '1.0.1');
  });

  it('rotates FCM token on same installation', async () => {
    const prisma = createMockPrisma();
    await registerCustomerDeviceToken({
      organizationPrisma: prisma,
      customerUserId: USER_A,
      payload: payload(),
      now: NOW,
    });
    await registerCustomerDeviceToken({
      organizationPrisma: prisma,
      customerUserId: USER_A,
      payload: payload({ fcmToken: TOKEN_A2 }),
      now: NOW,
    });
    const store = (prisma as OrganizationPrismaClient & { _rows: DeviceRow[] })._rows;
    assert.equal(store.length, 1);
    assert.equal(store[0].fcmToken, TOKEN_A2);
    assert.equal(store[0].revokedAt, null);
  });

  it('supports multiple devices per customer', async () => {
    const prisma = createMockPrisma();
    await registerCustomerDeviceToken({
      organizationPrisma: prisma,
      customerUserId: USER_A,
      payload: payload(),
      now: NOW,
    });
    await registerCustomerDeviceToken({
      organizationPrisma: prisma,
      customerUserId: USER_A,
      payload: payload({ fcmToken: TOKEN_B, installationId: INSTALL_B }),
      now: NOW,
    });
    const store = (prisma as OrganizationPrismaClient & { _rows: DeviceRow[] })._rows;
    assert.equal(store.length, 2);
    assert.equal(store.filter((r) => !r.revokedAt).length, 2);
  });

  it('reassigns active FCM token from user A to user B', async () => {
    const prisma = createMockPrisma();
    await registerCustomerDeviceToken({
      organizationPrisma: prisma,
      customerUserId: USER_A,
      payload: payload(),
      now: NOW,
    });
    await registerCustomerDeviceToken({
      organizationPrisma: prisma,
      customerUserId: USER_B,
      payload: payload({ installationId: 'install-user-b-phone' }),
      now: NOW,
    });
    const store = (prisma as OrganizationPrismaClient & { _rows: DeviceRow[] })._rows;
    const old = store.find((r) => r.customerUserId === USER_A)!;
    const newer = store.find((r) => r.customerUserId === USER_B)!;
    assert.ok(!isActiveRow(old));
    assert.equal(newer.fcmToken, TOKEN_A);
    assert.ok(isActiveRow(newer));
  });

  it('rejects registration for unauthorized customer session', async () => {
    const prisma = createMockPrisma();
    await assert.rejects(
      () =>
        registerCustomerDeviceToken({
          organizationPrisma: prisma,
          customerUserId: 'disabled-user-id',
          payload: payload(),
          now: NOW,
        }),
      (e: unknown) => e instanceof AuthError && e.code === 'AUTH_ACCOUNT_DISABLED',
    );
  });

  it('re-activates token after logout revoke and same-device re-login register', async () => {
    const prisma = createMockPrisma();
    await registerCustomerDeviceToken({
      organizationPrisma: prisma,
      customerUserId: USER_A,
      payload: payload(),
      now: NOW,
    });
    await revokeCustomerDeviceToken({
      organizationPrisma: prisma,
      customerUserId: USER_A,
      installationIdRaw: INSTALL_A,
      now: NOW,
    });
    const store = (prisma as OrganizationPrismaClient & { _rows: DeviceRow[] })._rows;
    assert.ok(store[0].revokedAt);

    const result = await registerCustomerDeviceToken({
      organizationPrisma: prisma,
      customerUserId: USER_A,
      payload: payload(),
      now: NOW,
    });
    assert.equal(result.created, false);
    assert.equal(store.length, 1);
    assert.equal(store[0].revokedAt, null);
    assert.ok(isActiveRow(store[0]));
  });

  it('revokes own device and is idempotent', async () => {
    const prisma = createMockPrisma();
    await registerCustomerDeviceToken({
      organizationPrisma: prisma,
      customerUserId: USER_A,
      payload: payload(),
      now: NOW,
    });
    const first = await revokeCustomerDeviceToken({
      organizationPrisma: prisma,
      customerUserId: USER_A,
      installationIdRaw: INSTALL_A,
      now: NOW,
    });
    assert.equal(first.alreadyRevoked, false);
    const second = await revokeCustomerDeviceToken({
      organizationPrisma: prisma,
      customerUserId: USER_A,
      installationIdRaw: INSTALL_A,
      now: NOW,
    });
    assert.equal(second.alreadyRevoked, true);
  });

  it('does not revoke another customer installation (cross-user)', async () => {
    const prisma = createMockPrisma();
    await registerCustomerDeviceToken({
      organizationPrisma: prisma,
      customerUserId: USER_A,
      payload: payload(),
      now: NOW,
    });
    const result = await revokeCustomerDeviceToken({
      organizationPrisma: prisma,
      customerUserId: USER_B,
      installationIdRaw: INSTALL_A,
      now: NOW,
    });
    assert.equal(result.alreadyRevoked, true);
    const store = (prisma as OrganizationPrismaClient & { _rows: DeviceRow[] })._rows;
    assert.ok(isActiveRow(store[0]));
  });

  it('logout flow can revoke device when installationId is provided', async () => {
    const prisma = createMockPrisma();
    await registerCustomerDeviceToken({
      organizationPrisma: prisma,
      customerUserId: USER_A,
      payload: payload(),
      now: NOW,
    });

    const raw = 'logout-device-token-test';
    const rows = [
      {
        id: 'rt-1',
        user_id: USER_A,
        token_hash: hashRefreshToken(raw),
        token_family_id: 'family-1',
        expires_at: new Date('2027-01-01'),
        revoked_at: null,
        consumed_at: null,
      },
    ];
    const logoutPrisma = {
      $transaction: async (fn: (tx: unknown) => Promise<unknown>) =>
        fn({
          $queryRaw: async () => [{ ...rows[0] }],
          refreshToken: {
            updateMany: async () => ({ count: 1 }),
          },
        }),
    } as unknown as OrganizationPrismaClient;

    await logoutCustomerSession({
      organizationPrisma: logoutPrisma,
      authenticatedUserId: USER_A,
      refreshTokenRaw: raw,
      now: NOW,
    });

    await revokeCustomerDeviceToken({
      organizationPrisma: prisma,
      customerUserId: USER_A,
      installationIdRaw: INSTALL_A,
      now: NOW,
    });

    const store = (prisma as OrganizationPrismaClient & { _rows: DeviceRow[] })._rows;
    assert.ok(store[0].revokedAt);
  });

  it('tenant isolation uses organization prisma only (separate stores)', async () => {
    const orgA = createMockPrisma();
    const orgB = createMockPrisma();
    await registerCustomerDeviceToken({
      organizationPrisma: orgA,
      customerUserId: USER_A,
      payload: payload(),
      now: NOW,
    });
    await registerCustomerDeviceToken({
      organizationPrisma: orgB,
      customerUserId: USER_A,
      payload: payload(),
      now: NOW,
    });
    assert.equal((orgA as OrganizationPrismaClient & { _rows: DeviceRow[] })._rows.length, 1);
    assert.equal((orgB as OrganizationPrismaClient & { _rows: DeviceRow[] })._rows.length, 1);
  });

  it('customer OpenAPI documents device token routes', () => {
    const doc = getSurfaceOpenApiDocument('customer');
    const paths = Object.keys(doc.paths);
    assert.ok(paths.includes('/api/me/device-tokens'));
    assert.ok(!paths.includes('/api/admin/membership/lookup'));
  });
});
