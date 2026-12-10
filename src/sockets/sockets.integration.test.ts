import 'dotenv/config';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { describe, it, beforeEach, afterEach } from 'node:test';

import jwt from 'jsonwebtoken';
import { io as createClient, type Socket as ClientSocket } from 'socket.io-client';
import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';

import { signOrgAccessToken } from '../modules/auth/jwt/signOrgAccessToken';
import { getOrgJwtAudience, getOrgJwtIssuer } from '../modules/auth/jwt/orgJwt.config';
import { DAN_CAFE_ORGANIZATION_SLUG } from '../tenant/constants';
import type { TenantContext } from '../tenant/types';
import type { StaffAuthorizationContext } from '../middleware/authorization/loadStaffAuthorization';
import {
  branchRoomName,
  customerRoomName,
} from './socketRooms';
import {
  closeSocketIo,
  getSocketIoServer,
  initializeSocketIo,
  resetSocketIoForTest,
  resetSocketIoRuntimeOverridesForTest,
  setSocketIoRuntimeOverridesForTest,
} from './index';
import type { SocketPrincipal } from './socketTypes';

const JWT_SECRET = 'test-org-jwt-secret-min-16-chars';
const ORG_ID = 'org-uuid';
const BRANCH_A = 'branch-a';
const BRANCH_B = 'branch-b';
const STAFF_USER = 'staff-user';
const CUSTOMER_USER = 'customer-user';

const mockOrganizationPrisma = {} as OrganizationPrismaClient;

function mockTenant(
  organizationId = ORG_ID,
  organizationSlug = DAN_CAFE_ORGANIZATION_SLUG,
): TenantContext {
  return {
    organizationId,
    organizationSlug,
    resolutionSource: 'development-slug-header',
    organizationPrisma: mockOrganizationPrisma,
  };
}

function staffPrincipal(
  userId: string,
  staff: Partial<StaffAuthorizationContext> & Pick<StaffAuthorizationContext, 'assignedBranchIds' | 'roles'>,
): SocketPrincipal {
  return {
    kind: 'staff',
    userId,
    staff: {
      userId,
      isOrganizationAdmin: staff.roles.includes('ADMIN'),
      assignedBranchIds: staff.assignedBranchIds,
      roles: staff.roles,
    },
  };
}

function listen(httpServer: http.Server): Promise<number> {
  return new Promise((resolve, reject) => {
    httpServer.once('error', reject);
    httpServer.listen(0, '127.0.0.1', () => {
      const address = httpServer.address() as AddressInfo;
      resolve(address.port);
    });
  });
}

async function connectClient(
  port: number,
  options: { token?: string; organizationSlug?: string },
): Promise<ClientSocket> {
  return new Promise((resolve, reject) => {
    const socket = createClient(`http://127.0.0.1:${port}`, {
      autoConnect: true,
      forceNew: true,
      reconnection: false,
      transports: ['websocket'],
      auth: {
        token: options.token,
        organizationSlug: options.organizationSlug ?? DAN_CAFE_ORGANIZATION_SLUG,
      },
    });
    const timer = setTimeout(() => {
      socket.close();
      reject(new Error('connect timeout'));
    }, 5_000);
    socket.on('connect', () => {
      clearTimeout(timer);
      resolve(socket);
    });
    socket.on('connect_error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
  });
}

async function expectConnectError(port: number, options: { token?: string }): Promise<string> {
  try {
    await connectClient(port, options);
    assert.fail('expected connection to fail');
  } catch (error) {
    assert.ok(error instanceof Error);
    return error.message;
  }
}

function socketRoomSet(serverSideId: string): Set<string> {
  const server = getSocketIoServer();
  assert.ok(server);
  const entry = server.sockets.sockets.get(serverSideId);
  assert.ok(entry);
  return entry.rooms;
}

describe('Socket.IO Phase 1', () => {
  const envBackup = { ...process.env };
  let httpServer: http.Server;
  let port: number;

  beforeEach(async () => {
    process.env = { ...envBackup, ORG_JWT_SECRET: JWT_SECRET, NODE_ENV: 'test' };
    process.env.TENANT_RESOLVER_MODE = 'slug-header';
    if (!process.env.DATABASE_URL) {
      process.env.DATABASE_URL =
        process.env.ORGANIZATION_DATABASE_URL ??
        'postgresql://postgres:postgres@127.0.0.1:5433/dan_cafe?schema=public';
    }
    await resetSocketIoForTest();
    resetSocketIoRuntimeOverridesForTest();
    setSocketIoRuntimeOverridesForTest({
      resolveSocketTenant: async () => mockTenant(),
    });
    httpServer = http.createServer();
    initializeSocketIo(httpServer);
    port = await listen(httpServer);
  });

  afterEach(async () => {
    await resetSocketIoForTest();
    resetSocketIoRuntimeOverridesForTest();
    process.env = envBackup;
    httpServer.closeAllConnections?.();
    await new Promise<void>((resolve) => {
      httpServer.close(() => resolve());
    });
  });

  it('accepts a valid staff connection and joins authorized branch rooms', async () => {
    setSocketIoRuntimeOverridesForTest({
      resolveSocketTenant: async () => mockTenant(),
      resolveSocketPrincipal: async () =>
        staffPrincipal(STAFF_USER, { roles: ['MANAGER'], assignedBranchIds: [BRANCH_A] }),
    });
    const { accessToken } = signOrgAccessToken({
      userId: STAFF_USER,
      organizationId: ORG_ID,
      organizationSlug: DAN_CAFE_ORGANIZATION_SLUG,
      roles: ['MANAGER'],
    });
    const client = await connectClient(port, { token: accessToken });
    const rooms = socketRoomSet(client.id!);
    assert.ok(rooms.has(branchRoomName(ORG_ID, BRANCH_A)));
    client.close();
  });

  it('accepts a valid customer connection and joins customer room', async () => {
    setSocketIoRuntimeOverridesForTest({
      resolveSocketTenant: async () => mockTenant(),
      resolveSocketPrincipal: async () => ({ kind: 'customer', userId: CUSTOMER_USER }),
    });
    const { accessToken } = signOrgAccessToken({
      userId: CUSTOMER_USER,
      organizationId: ORG_ID,
      organizationSlug: DAN_CAFE_ORGANIZATION_SLUG,
      roles: ['CUSTOMER'],
    });
    const client = await connectClient(port, { token: accessToken });
    const rooms = socketRoomSet(client.id!);
    assert.ok(rooms.has(customerRoomName(ORG_ID, CUSTOMER_USER)));
    client.close();
  });

  it('rejects missing token', async () => {
    const code = await expectConnectError(port, {});
    assert.equal(code, 'AUTH_ACCESS_TOKEN_REQUIRED');
  });

  it('rejects invalid token', async () => {
    const code = await expectConnectError(port, { token: 'not-a-jwt' });
    assert.equal(code, 'AUTH_ACCESS_TOKEN_INVALID');
  });

  it('rejects expired token', async () => {
    const expired = jwt.sign(
      {
        organizationId: ORG_ID,
        organizationSlug: DAN_CAFE_ORGANIZATION_SLUG,
        roles: ['CUSTOMER'],
      },
      JWT_SECRET,
      {
        subject: CUSTOMER_USER,
        issuer: getOrgJwtIssuer(),
        audience: getOrgJwtAudience(),
        expiresIn: -30,
      },
    );
    const code = await expectConnectError(port, { token: expired });
    assert.equal(code, 'AUTH_ACCESS_TOKEN_EXPIRED');
  });

  it('rejects wrong JWT audience (wrong token type)', async () => {
    const wrongAudience = jwt.sign(
      {
        organizationId: ORG_ID,
        organizationSlug: DAN_CAFE_ORGANIZATION_SLUG,
        roles: ['CUSTOMER'],
      },
      JWT_SECRET,
      {
        subject: CUSTOMER_USER,
        issuer: getOrgJwtIssuer(),
        audience: 'legacy-api',
        expiresIn: 300,
      },
    );
    const code = await expectConnectError(port, { token: wrongAudience });
    assert.equal(code, 'AUTH_ACCESS_TOKEN_INVALID');
  });

  it('rejects cross-organization token', async () => {
    const { accessToken } = signOrgAccessToken({
      userId: CUSTOMER_USER,
      organizationId: 'other-org',
      organizationSlug: 'other-slug',
      roles: ['CUSTOMER'],
    });
    const code = await expectConnectError(port, { token: accessToken });
    assert.equal(code, 'AUTH_ACCESS_TENANT_MISMATCH');
  });

  it('does not place staff in unauthorized branch rooms', async () => {
    setSocketIoRuntimeOverridesForTest({
      resolveSocketTenant: async () => mockTenant(),
      resolveSocketPrincipal: async () =>
        staffPrincipal(STAFF_USER, { roles: ['EMPLOYEE'], assignedBranchIds: [BRANCH_A] }),
    });
    const { accessToken } = signOrgAccessToken({
      userId: STAFF_USER,
      organizationId: ORG_ID,
      organizationSlug: DAN_CAFE_ORGANIZATION_SLUG,
      roles: ['EMPLOYEE'],
    });
    const client = await connectClient(port, { token: accessToken });
    const rooms = socketRoomSet(client.id!);
    assert.ok(rooms.has(branchRoomName(ORG_ID, BRANCH_A)));
    assert.equal(rooms.has(branchRoomName(ORG_ID, BRANCH_B)), false);
    client.close();
  });

  it('does not place customers in staff branch rooms', async () => {
    setSocketIoRuntimeOverridesForTest({
      resolveSocketTenant: async () => mockTenant(),
      resolveSocketPrincipal: async () => ({ kind: 'customer', userId: CUSTOMER_USER }),
    });
    const { accessToken } = signOrgAccessToken({
      userId: CUSTOMER_USER,
      organizationId: ORG_ID,
      organizationSlug: DAN_CAFE_ORGANIZATION_SLUG,
      roles: ['CUSTOMER'],
    });
    const client = await connectClient(port, { token: accessToken });
    const rooms = socketRoomSet(client.id!);
    assert.equal(rooms.has(branchRoomName(ORG_ID, BRANCH_A)), false);
    client.close();
  });

  it('does not place staff in customer rooms', async () => {
    setSocketIoRuntimeOverridesForTest({
      resolveSocketTenant: async () => mockTenant(),
      resolveSocketPrincipal: async () =>
        staffPrincipal(STAFF_USER, { roles: ['MANAGER'], assignedBranchIds: [BRANCH_A] }),
    });
    const { accessToken } = signOrgAccessToken({
      userId: STAFF_USER,
      organizationId: ORG_ID,
      organizationSlug: DAN_CAFE_ORGANIZATION_SLUG,
      roles: ['MANAGER'],
    });
    const client = await connectClient(port, { token: accessToken });
    const rooms = socketRoomSet(client.id!);
    assert.equal(rooms.has(customerRoomName(ORG_ID, STAFF_USER)), false);
    client.close();
  });

  it('supports multiple authorized staff connections', async () => {
    setSocketIoRuntimeOverridesForTest({
      resolveSocketTenant: async () => mockTenant(),
      resolveSocketPrincipal: async () =>
        staffPrincipal(STAFF_USER, { roles: ['MANAGER'], assignedBranchIds: [BRANCH_A] }),
    });
    const { accessToken } = signOrgAccessToken({
      userId: STAFF_USER,
      organizationId: ORG_ID,
      organizationSlug: DAN_CAFE_ORGANIZATION_SLUG,
      roles: ['MANAGER'],
    });
    const first = await connectClient(port, { token: accessToken });
    const second = await connectClient(port, { token: accessToken });
    assert.notEqual(first.id, second.id);
    assert.ok(socketRoomSet(first.id!).has(branchRoomName(ORG_ID, BRANCH_A)));
    assert.ok(socketRoomSet(second.id!).has(branchRoomName(ORG_ID, BRANCH_A)));
    first.close();
    second.close();
  });

  it('initializes once and closes gracefully on shutdown', async () => {
    const first = getSocketIoServer();
    const second = initializeSocketIo(httpServer);
    assert.equal(first, second);

    setSocketIoRuntimeOverridesForTest({
      resolveSocketTenant: async () => mockTenant(),
      resolveSocketPrincipal: async () => ({ kind: 'customer', userId: CUSTOMER_USER }),
    });

    const { accessToken } = signOrgAccessToken({
      userId: CUSTOMER_USER,
      organizationId: ORG_ID,
      organizationSlug: DAN_CAFE_ORGANIZATION_SLUG,
      roles: ['CUSTOMER'],
    });
    const client = await connectClient(port, { token: accessToken });
    await closeSocketIo();
    assert.equal(getSocketIoServer(), null);
    await new Promise<void>((resolve) => {
      if (!client.connected) {
        resolve();
        return;
      }
      client.on('disconnect', () => resolve());
    });
  });
});
