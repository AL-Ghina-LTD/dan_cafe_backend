import assert from 'node:assert/strict';
import { describe, it, beforeEach, afterEach } from 'node:test';

import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';
import { OrganizationUserStatus } from '@prisma/client-organization';

import { ORGANIZATION_ROLE_KEYS } from '../auth/roles/organizationRoleKeys';
import { StaffError } from './errors';
import {
  createStaff,
  getStaffById,
  listStaff,
  patchStaffStatus,
  replaceStaffBranches,
  updateStaff,
} from './staff.service';

const ADMIN_ID = '11111111-1111-4111-8111-111111111111';
const MANAGER_ID = '22222222-2222-4222-8222-222222222222';
const CUSTOMER_ID = '33333333-3333-4333-8333-333333333333';
const BRANCH_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const BRANCH_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const ROLE_MANAGER = 'role-manager-id';
const ROLE_EMPLOYEE = 'role-employee-id';
const ROLE_CUSTOMER = 'role-customer-id';
const ROLE_ADMIN = 'role-admin-id';

type MockUser = {
  id: string;
  email: string | null;
  fullName: string | null;
  passwordHash: string | null;
  status: OrganizationUserStatus;
  deletedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  userRoles: Array<{ role: { key: string; id: string } }>;
  staffBranchAssignments: Array<{
    branch: { id: string; code: string; nameEn: string; nameAr: string };
  }>;
};

type Store = {
  users: Map<string, MockUser>;
  branches: Set<string>;
  assignments: Array<{ userId: string; branchId: string }>;
  roles: Map<string, { id: string; key: string }>;
};

function createStore(): Store {
  return {
    users: new Map(),
    branches: new Set([BRANCH_A, BRANCH_B]),
    assignments: [],
    roles: new Map([
      [ORGANIZATION_ROLE_KEYS.MANAGER, { id: ROLE_MANAGER, key: ORGANIZATION_ROLE_KEYS.MANAGER }],
      [ORGANIZATION_ROLE_KEYS.EMPLOYEE, { id: ROLE_EMPLOYEE, key: ORGANIZATION_ROLE_KEYS.EMPLOYEE }],
      [ORGANIZATION_ROLE_KEYS.CUSTOMER, { id: ROLE_CUSTOMER, key: ORGANIZATION_ROLE_KEYS.CUSTOMER }],
      [ORGANIZATION_ROLE_KEYS.ADMIN, { id: ROLE_ADMIN, key: ORGANIZATION_ROLE_KEYS.ADMIN }],
    ]),
  };
}

function buildUser(partial: Partial<MockUser> & { id: string }): MockUser {
  const now = new Date('2026-10-06T12:00:00.000Z');
  return {
    email: 'user@example.com',
    fullName: 'User',
    passwordHash: 'hash',
    status: OrganizationUserStatus.ACTIVE,
    deletedAt: null,
    createdAt: now,
    updatedAt: now,
    userRoles: [],
    staffBranchAssignments: [],
    ...partial,
  };
}

const NEW_STAFF_IDS = [
  '44444441-4444-4444-8444-444444444441',
  '44444442-4444-4444-8444-444444444442',
  '44444443-4444-4444-8444-444444444443',
  '44444444-4444-4444-8444-444444444444',
  '44444445-4444-4444-8444-444444444445',
  '44444446-4444-4444-8444-444444444446',
];
let nextStaffIdIndex = 0;

function createMockPrisma(store: Store): OrganizationPrismaClient {
  const tx = {
    role: {
      findUnique: async ({ where }: { where: { key: string } }) =>
        store.roles.get(where.key) ?? null,
    },
    branch: {
      findMany: async ({ where }: { where: { id: { in: string[] } } }) =>
        where.id.in.filter((id) => store.branches.has(id)).map((id) => ({ id })),
    },
    organizationUser: {
      findFirst: async (args?: {
        where?: {
          id?: string;
          deletedAt?: null;
          email?: { equals: string; mode: string };
          NOT?: { id: string };
        };
      }) => {
        for (const user of store.users.values()) {
          if (args?.where?.deletedAt === null && user.deletedAt) continue;
          if (args?.where?.id && user.id !== args.where.id) continue;
          if (args?.where?.email) {
            const target = args.where.email.equals.toLowerCase();
            if ((user.email ?? '').toLowerCase() !== target) continue;
          }
          if (args?.where?.NOT?.id && user.id === args.where.NOT.id) continue;
          return hydrateUser(store, user);
        }
        return null;
      },
      findMany: async () =>
        [...store.users.values()].map((u) => hydrateUser(store, u)),
      create: async ({ data, include }: { data: Record<string, unknown>; include?: unknown }) => {
        const id = NEW_STAFF_IDS[nextStaffIdIndex++] ?? NEW_STAFF_IDS[0]!;
        const roleId = (data.userRoles as { create: { roleId: string } }).create.roleId;
        const roleKey =
          [...store.roles.entries()].find(([, r]) => r.id === roleId)?.[0] ?? 'MANAGER';
        const branchCreates = (data.staffBranchAssignments as { create: { branchId: string }[] })
          .create;
        const user = buildUser({
          id,
          email: data.email as string,
          fullName: data.fullName as string,
          passwordHash: data.passwordHash as string,
          userRoles: [{ role: { id: roleId, key: roleKey } }],
        });
        store.users.set(id, user);
        for (const row of branchCreates) {
          store.assignments.push({ userId: id, branchId: row.branchId });
        }
        return hydrateUser(store, user);
      },
      update: async ({
        where,
        data,
        include,
      }: {
        where: { id: string };
        data: Record<string, unknown>;
        include?: unknown;
      }) => {
        const user = store.users.get(where.id);
        if (!user) throw new Error('missing');
        Object.assign(user, data);
        user.updatedAt = new Date('2026-10-06T13:00:00.000Z');
        return hydrateUser(store, user);
      },
      findFirstOrThrow: async ({ where }: { where: { id: string } }) => {
        const user = store.users.get(where.id);
        if (!user) throw new Error('missing');
        return hydrateUser(store, user);
      },
    },
    staffBranchAssignment: {
      deleteMany: async ({ where }: { where: { userId: string } }) => {
        store.assignments = store.assignments.filter((a) => a.userId !== where.userId);
        return { count: 1 };
      },
      createMany: async ({ data }: { data: { userId: string; branchId: string }[] }) => {
        store.assignments.push(...data);
        return { count: data.length };
      },
    },
  };

  function hydrateUser(store: Store, user: MockUser) {
    const assignments = store.assignments
      .filter((a) => a.userId === user.id)
      .map((a) => ({
        branch: {
          id: a.branchId,
          code: a.branchId === BRANCH_A ? 'A' : 'B',
          nameEn: a.branchId === BRANCH_A ? 'Branch A' : 'Branch B',
          nameAr: '???',
        },
      }));
    return { ...user, staffBranchAssignments: assignments };
  }

  return {
    $transaction: async (fn: (client: typeof tx) => Promise<unknown>) => fn(tx),
    role: tx.role,
    branch: tx.branch,
    organizationUser: tx.organizationUser,
    staffBranchAssignment: tx.staffBranchAssignment,
  } as unknown as OrganizationPrismaClient;
}

describe('staff management service', () => {
  let store: Store;
  let prisma: OrganizationPrismaClient;

  beforeEach(() => {
    nextStaffIdIndex = 0;
    store = createStore();
    store.users.set(
      ADMIN_ID,
      buildUser({
        id: ADMIN_ID,
        email: 'admin@dancafe.com',
        fullName: 'Admin',
        userRoles: [{ role: { id: ROLE_ADMIN, key: ORGANIZATION_ROLE_KEYS.ADMIN } }],
      }),
    );
    store.users.set(
      CUSTOMER_ID,
      buildUser({
        id: CUSTOMER_ID,
        email: 'customer@dancafe.com',
        fullName: 'Customer',
        userRoles: [{ role: { id: ROLE_CUSTOMER, key: ORGANIZATION_ROLE_KEYS.CUSTOMER } }],
      }),
    );
    prisma = createMockPrisma(store);
  });

  it('ADMIN creates MANAGER with branch assignments', async () => {
    const staff = await createStaff({
      organizationPrisma: prisma,
      assignedByUserId: ADMIN_ID,
      payload: {
        fullName: 'Branch Manager',
        email: 'manager@dancafe.com',
        password: 'StrongPassword123!',
        role: 'MANAGER',
        branchIds: [BRANCH_A],
      },
    });
    assert.equal(staff.roles[0], 'MANAGER');
    assert.equal(staff.branches.length, 1);
    assert.equal(staff.branches[0]?.id, BRANCH_A);
    assert.ok(!('passwordHash' in staff));
    assert.ok(!('password' in staff));
  });

  it('rejects ADMIN role on create', async () => {
    await assert.rejects(
      () =>
        createStaff({
          organizationPrisma: prisma,
          assignedByUserId: ADMIN_ID,
          payload: {
            fullName: 'Bad',
            email: 'bad@dancafe.com',
            password: 'StrongPassword123!',
            role: 'ADMIN' as 'MANAGER',
            branchIds: [BRANCH_A],
          },
        }),
      (e: unknown) => e instanceof StaffError && e.code === 'STAFF_INVALID_ROLE',
    );
  });

  it('rejects duplicate email', async () => {
    await createStaff({
      organizationPrisma: prisma,
      assignedByUserId: ADMIN_ID,
      payload: {
        fullName: 'One',
        email: 'dup@dancafe.com',
        password: 'StrongPassword123!',
        role: 'EMPLOYEE',
        branchIds: [BRANCH_A],
      },
    });
    await assert.rejects(
      () =>
        createStaff({
          organizationPrisma: prisma,
          assignedByUserId: ADMIN_ID,
          payload: {
            fullName: 'Two',
            email: 'dup@dancafe.com',
            password: 'StrongPassword123!',
            role: 'EMPLOYEE',
            branchIds: [BRANCH_A],
          },
        }),
      (e: unknown) => e instanceof StaffError && e.code === 'STAFF_EMAIL_ALREADY_EXISTS',
    );
  });

  it('rejects missing branch', async () => {
    await assert.rejects(
      () =>
        createStaff({
          organizationPrisma: prisma,
          assignedByUserId: ADMIN_ID,
          payload: {
            fullName: 'X',
            email: 'x@dancafe.com',
            password: 'StrongPassword123!',
            role: 'EMPLOYEE',
            branchIds: ['cccccccc-cccc-4ccc-8ccc-cccccccccccc'],
          },
        }),
      (e: unknown) => e instanceof StaffError && e.code === 'STAFF_BRANCH_NOT_FOUND',
    );
  });

  it('lists staff excluding CUSTOMER-only users', async () => {
    await createStaff({
      organizationPrisma: prisma,
      assignedByUserId: ADMIN_ID,
      payload: {
        fullName: 'Emp',
        email: 'emp@dancafe.com',
        password: 'StrongPassword123!',
        role: 'EMPLOYEE',
        branchIds: [BRANCH_B],
      },
    });
    const result = await listStaff({ organizationPrisma: prisma, filters: {} });
    assert.ok(result.staff.some((s) => s.email === 'admin@dancafe.com'));
    assert.ok(result.staff.some((s) => s.email === 'emp@dancafe.com'));
    assert.ok(!result.staff.some((s) => s.email === 'customer@dancafe.com'));
  });

  it('get staff returns 404 for CUSTOMER', async () => {
    await assert.rejects(
      () =>
        getStaffById({
          organizationPrisma: prisma,
          staffIdParam: CUSTOMER_ID,
        }),
      (e: unknown) => e instanceof StaffError && e.code === 'STAFF_NOT_FOUND',
    );
  });

  it('updates profile fields', async () => {
    const created = await createStaff({
      organizationPrisma: prisma,
      assignedByUserId: ADMIN_ID,
      payload: {
        fullName: 'Mgr',
        email: 'mgr@dancafe.com',
        password: 'StrongPassword123!',
        role: 'MANAGER',
        branchIds: [BRANCH_A],
      },
    });
    const updated = await updateStaff({
      organizationPrisma: prisma,
      staffIdParam: created.id,
      payload: { fullName: 'Updated Manager', email: 'manager2@dancafe.com' },
    });
    assert.equal(updated.fullName, 'Updated Manager');
    assert.equal(updated.email, 'manager2@dancafe.com');
  });

  it('patches status to INACTIVE (DISABLED in DB)', async () => {
    const created = await createStaff({
      organizationPrisma: prisma,
      assignedByUserId: ADMIN_ID,
      payload: {
        fullName: 'Mgr',
        email: 'inactive@dancafe.com',
        password: 'StrongPassword123!',
        role: 'MANAGER',
        branchIds: [BRANCH_A],
      },
    });
    const patched = await patchStaffStatus({
      organizationPrisma: prisma,
      staffIdParam: created.id,
      status: 'INACTIVE',
    });
    assert.equal(patched.status, 'INACTIVE');
  });

  it('replaces branch assignments completely', async () => {
    const created = await createStaff({
      organizationPrisma: prisma,
      assignedByUserId: ADMIN_ID,
      payload: {
        fullName: 'Mgr',
        email: 'branches@dancafe.com',
        password: 'StrongPassword123!',
        role: 'MANAGER',
        branchIds: [BRANCH_A, BRANCH_B],
      },
    });
    assert.equal(created.branches.length, 2);
    const replaced = await replaceStaffBranches({
      organizationPrisma: prisma,
      staffIdParam: created.id,
      branchIds: [BRANCH_A],
    });
    assert.equal(replaced.branches.length, 1);
    assert.equal(replaced.branches[0]?.id, BRANCH_A);
  });

  it('getStaffById returns MANAGER branches for created manager', async () => {
    const created = await createStaff({
      organizationPrisma: prisma,
      assignedByUserId: ADMIN_ID,
      payload: {
        fullName: 'Login Mgr',
        email: 'loginmgr@dancafe.com',
        password: 'StrongPassword123!',
        role: 'MANAGER',
        branchIds: [BRANCH_A],
      },
    });
    const loaded = await getStaffById({
      organizationPrisma: prisma,
      staffIdParam: created.id,
    });
    assert.deepEqual(loaded.roles, ['MANAGER']);
    assert.equal(loaded.branches[0]?.code, 'A');
  });
});
