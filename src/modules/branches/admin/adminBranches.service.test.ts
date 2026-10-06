import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';
import { BranchStatus, Prisma } from '@prisma/client-organization';

import { AuthError } from '../../auth/errors';
import type { StaffAuthorizationContext } from '../../../middleware/authorization/loadStaffAuthorization';
import { BranchError } from '../errors';
import { listActiveBranches } from '../listBranches.service';
import { createBranch } from './createBranch.service';
import { listAdminBranches } from './listAdminBranches.service';
import { patchBranchStatus } from './patchBranchStatus.service';
import { updateBranch } from './updateBranch.service';
import { applyManagerBranchUpdateAuthorization } from './branchInput';

const BRANCH_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const OTHER_BRANCH_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

const sampleOpeningHours = [
  { dayOfWeek: 0, isClosed: false, openTime: '08:00:00', closeTime: '22:00:00' },
];

const createPayload = {
  code: 'NEW-01',
  nameEn: 'New Branch',
  nameAr: '???',
  descriptionEn: null,
  descriptionAr: null,
  phone: null,
  email: null,
  addressEn: 'Address EN',
  addressAr: 'Address AR',
  cityEn: 'City EN',
  cityAr: 'City AR',
  latitude: '24.7135517',
  longitude: '46.6752957',
  timezone: 'Asia/Riyadh',
  status: BranchStatus.ACTIVE,
  isPickupEnabled: true,
  sortOrder: 0,
  openingHours: sampleOpeningHours.map((row) => ({
    dayOfWeek: row.dayOfWeek,
    isClosed: row.isClosed,
    openTime: new Date('1970-01-01T08:00:00.000Z'),
    closeTime: new Date('1970-01-01T22:00:00.000Z'),
  })),
};

function adminStaff(): StaffAuthorizationContext {
  return {
    userId: 'admin-user',
    roles: ['ADMIN'],
    assignedBranchIds: [],
    isOrganizationAdmin: true,
  };
}

function managerStaff(branchIds: string[]): StaffAuthorizationContext {
  return {
    userId: 'manager-user',
    roles: ['MANAGER'],
    assignedBranchIds: branchIds,
    isOrganizationAdmin: false,
  };
}

function employeeStaff(): StaffAuthorizationContext {
  return {
    userId: 'employee-user',
    roles: ['EMPLOYEE'],
    assignedBranchIds: [BRANCH_ID],
    isOrganizationAdmin: false,
  };
}

describe('listAdminBranches', () => {
  it('ADMIN lists active and inactive branches', async () => {
    const prisma = {
      branch: {
        findMany: async (args: { where: Record<string, unknown> }) => {
          assert.deepEqual(args.where, {});
          return [
            {
              id: BRANCH_ID,
              code: 'A',
              nameEn: 'Active',
              nameAr: 'A',
              descriptionEn: null,
              descriptionAr: null,
              phone: null,
              email: null,
              addressEn: 'x',
              addressAr: 'x',
              cityEn: 'c',
              cityAr: 'c',
              latitude: { toNumber: () => 24 },
              longitude: { toNumber: () => 46 },
              timezone: 'Asia/Riyadh',
              status: BranchStatus.ACTIVE,
              isPickupEnabled: true,
              sortOrder: 0,
              openingHours: [],
            },
            {
              id: OTHER_BRANCH_ID,
              code: 'B',
              nameEn: 'Inactive',
              nameAr: 'B',
              descriptionEn: null,
              descriptionAr: null,
              phone: null,
              email: null,
              addressEn: 'x',
              addressAr: 'x',
              cityEn: 'c',
              cityAr: 'c',
              latitude: { toNumber: () => 24 },
              longitude: { toNumber: () => 46 },
              timezone: 'Asia/Riyadh',
              status: BranchStatus.INACTIVE,
              isPickupEnabled: true,
              sortOrder: 1,
              openingHours: [],
            },
          ];
        },
      },
    } as unknown as OrganizationPrismaClient;

    const result = await listAdminBranches({ organizationPrisma: prisma, staff: adminStaff() });
    assert.equal(result.branches.length, 2);
  });

  it('MANAGER lists only assigned branches', async () => {
    const prisma = {
      branch: {
        findMany: async (args: { where: { id: { in: string[] } } }) => {
          assert.deepEqual(args.where.id.in, [BRANCH_ID]);
          return [];
        },
      },
    } as unknown as OrganizationPrismaClient;

    await listAdminBranches({
      organizationPrisma: prisma,
      staff: managerStaff([BRANCH_ID]),
    });
  });

  it('EMPLOYEE denied', async () => {
    const prisma = {} as OrganizationPrismaClient;
    await assert.rejects(
      () => listAdminBranches({ organizationPrisma: prisma, staff: employeeStaff() }),
      (error: unknown) => error instanceof AuthError && error.code === 'AUTH_FORBIDDEN',
    );
  });
});

describe('createBranch', () => {
  it('creates branch and opening hours in transaction', async () => {
    let txSteps = 0;
    const prisma = {
      $transaction: async (fn: (tx: unknown) => Promise<unknown>) => {
        txSteps += 1;
        const tx = {
          branch: {
            create: async () => ({
              id: BRANCH_ID,
              code: createPayload.code,
              nameEn: createPayload.nameEn,
              nameAr: createPayload.nameAr,
              descriptionEn: null,
              descriptionAr: null,
              phone: null,
              email: null,
              addressEn: createPayload.addressEn,
              addressAr: createPayload.addressAr,
              cityEn: createPayload.cityEn,
              cityAr: createPayload.cityAr,
              latitude: { toNumber: () => 24.7135517 },
              longitude: { toNumber: () => 46.6752957 },
              timezone: createPayload.timezone,
              status: BranchStatus.ACTIVE,
              isPickupEnabled: true,
              sortOrder: 0,
              openingHours: [
                {
                  dayOfWeek: 0,
                  isClosed: false,
                  openTime: new Date('1970-01-01T08:00:00.000Z'),
                  closeTime: new Date('1970-01-01T22:00:00.000Z'),
                },
              ],
            }),
          },
        };
        return fn(tx);
      },
    } as unknown as OrganizationPrismaClient;

    const branch = await createBranch({ organizationPrisma: prisma, payload: createPayload });
    assert.equal(branch.code, 'NEW-01');
    assert.equal(txSteps, 1);
  });

  it('maps duplicate code to BRANCH_CODE_ALREADY_EXISTS', async () => {
    const prisma = {
      $transaction: async () => {
        throw new Prisma.PrismaClientKnownRequestError('Unique', {
          code: 'P2002',
          clientVersion: 'test',
        });
      },
    } as unknown as OrganizationPrismaClient;

    await assert.rejects(
      () => createBranch({ organizationPrisma: prisma, payload: createPayload }),
      (error: unknown) =>
        error instanceof BranchError && error.code === 'BRANCH_CODE_ALREADY_EXISTS',
    );
  });
});

describe('updateBranch', () => {
  it('MANAGER can update assigned branch operational fields', async () => {
    const updates: Array<Record<string, unknown>> = [];
    const prisma = {
      branch: {
        findUnique: async () => ({ id: BRANCH_ID }),
        update: async (args: { data: Record<string, unknown> }) => {
          updates.push(args.data);
          return {
            id: BRANCH_ID,
            code: 'CODE',
            nameEn: 'Updated',
            nameAr: 'U',
            descriptionEn: null,
            descriptionAr: null,
            phone: '+966500000000',
            email: null,
            addressEn: 'x',
            addressAr: 'x',
            cityEn: 'c',
            cityAr: 'c',
            latitude: { toNumber: () => 24 },
            longitude: { toNumber: () => 46 },
            timezone: 'Asia/Riyadh',
            status: BranchStatus.ACTIVE,
            isPickupEnabled: false,
            sortOrder: 0,
            openingHours: [],
          };
        },
      },
      $transaction: async (fn: (tx: unknown) => Promise<unknown>) =>
        fn({
          branchOpeningHour: {
            deleteMany: async () => ({ count: 0 }),
            createMany: async () => ({ count: 1 }),
          },
          branch: prisma.branch,
        }),
    } as unknown as OrganizationPrismaClient;

    await updateBranch({
      organizationPrisma: prisma,
      staff: managerStaff([BRANCH_ID]),
      branchIdParam: BRANCH_ID,
      payload: { phone: '+966500000000', isPickupEnabled: false },
    });
    assert.equal(updates[0]?.phone, '+966500000000');
  });

  it('MANAGER denied for unassigned branch', async () => {
    const prisma = {
      branch: { findUnique: async () => ({ id: OTHER_BRANCH_ID }) },
    } as unknown as OrganizationPrismaClient;

    await assert.rejects(
      () =>
        updateBranch({
          organizationPrisma: prisma,
          staff: managerStaff([BRANCH_ID]),
          branchIdParam: OTHER_BRANCH_ID,
          payload: { phone: '1' },
        }),
      (error: unknown) => error instanceof BranchError && error.code === 'BRANCH_FORBIDDEN',
    );
  });

  it('MANAGER cannot send ADMIN-only fields', () => {
    assert.throws(
      () =>
        applyManagerBranchUpdateAuthorization({ code: 'NEW' }, {}, false),
      (error: unknown) => error instanceof BranchError && error.code === 'BRANCH_FORBIDDEN',
    );
  });

  it('rolls back when opening hour replace fails', async () => {
    const prisma = {
      branch: { findUnique: async () => ({ id: BRANCH_ID }) },
      $transaction: async (fn: (tx: unknown) => Promise<unknown>) =>
        fn({
          branchOpeningHour: {
            deleteMany: async () => {
              throw new Error('db failure');
            },
          },
          branch: { update: async () => ({}) },
        }),
    } as unknown as OrganizationPrismaClient;

    await assert.rejects(
      () =>
        updateBranch({
          organizationPrisma: prisma,
          staff: adminStaff(),
          branchIdParam: BRANCH_ID,
          payload: {
            openingHours: [
              {
                dayOfWeek: 0,
                isClosed: false,
                openTime: new Date('1970-01-01T08:00:00.000Z'),
                closeTime: new Date('1970-01-01T22:00:00.000Z'),
              },
            ],
          },
        }),
      (error: unknown) => error instanceof Error && error.message === 'db failure',
    );
  });
});

describe('patchBranchStatus', () => {
  it('ADMIN can deactivate branch', async () => {
    const prisma = {
      branch: {
        update: async () => ({
          id: BRANCH_ID,
          code: 'X',
          nameEn: 'X',
          nameAr: 'X',
          descriptionEn: null,
          descriptionAr: null,
          phone: null,
          email: null,
          addressEn: 'x',
          addressAr: 'x',
          cityEn: 'c',
          cityAr: 'c',
          latitude: { toNumber: () => 24 },
          longitude: { toNumber: () => 46 },
          timezone: 'Asia/Riyadh',
          status: BranchStatus.INACTIVE,
          isPickupEnabled: true,
          sortOrder: 0,
          openingHours: [],
        }),
      },
    } as unknown as OrganizationPrismaClient;

    const branch = await patchBranchStatus({
      organizationPrisma: prisma,
      branchIdParam: BRANCH_ID,
      status: BranchStatus.INACTIVE,
    });
    assert.equal(branch.status, 'INACTIVE');
  });
});

describe('customer vs admin visibility', () => {
  it('customer list excludes inactive branches', async () => {
    const prisma = {
      branch: {
        findMany: async (args: { where: { status: BranchStatus } }) => {
          assert.equal(args.where.status, BranchStatus.ACTIVE);
          return [];
        },
      },
    } as unknown as OrganizationPrismaClient;

    await listActiveBranches({ organizationPrisma: prisma });
  });
});
