import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';
import { BranchStatus } from '@prisma/client-organization';

import { BranchError } from './errors';
import { getActiveBranchById } from './getBranch.service';

const BRANCH_ID = '550e8400-e29b-41d4-a716-446655440000';

function branchRow(status: BranchStatus) {
  return {
    id: BRANCH_ID,
    code: 'DEV-SAMPLE',
    nameEn: 'Dev Branch',
    nameAr: '???',
    descriptionEn: null,
    descriptionAr: null,
    phone: null,
    email: null,
    addressEn: 'Address',
    addressAr: '?????',
    cityEn: 'City',
    cityAr: '?????',
    latitude: { toNumber: () => 24.7 },
    longitude: { toNumber: () => 46.6 },
    timezone: 'Asia/Riyadh',
    status,
    isPickupEnabled: true,
    sortOrder: 0,
    openingHours: [],
  };
}

describe('getActiveBranchById', () => {
  it('returns active branch by id', async () => {
    const prisma = {
      branch: {
        findFirst: async (args: { where: { id: string; status: BranchStatus } }) => {
          assert.equal(args.where.status, BranchStatus.ACTIVE);
          return branchRow(BranchStatus.ACTIVE);
        },
      },
    } as unknown as OrganizationPrismaClient;

    const result = await getActiveBranchById({
      organizationPrisma: prisma,
      branchIdParam: BRANCH_ID,
    });
    assert.equal(result.id, BRANCH_ID);
  });

  it('rejects invalid uuid', async () => {
    const prisma = { branch: { findFirst: async () => null } } as unknown as OrganizationPrismaClient;
    await assert.rejects(
      () =>
        getActiveBranchById({
          organizationPrisma: prisma,
          branchIdParam: 'not-a-uuid',
        }),
      (error: unknown) => {
        assert.ok(error instanceof BranchError);
        assert.equal(error.code, 'VALIDATION_ERROR');
        return true;
      },
    );
  });

  it('returns 404 for inactive or missing branch', async () => {
    const prisma = {
      branch: { findFirst: async () => null },
    } as unknown as OrganizationPrismaClient;

    await assert.rejects(
      () =>
        getActiveBranchById({
          organizationPrisma: prisma,
          branchIdParam: BRANCH_ID,
        }),
      (error: unknown) => {
        assert.ok(error instanceof BranchError);
        assert.equal(error.code, 'BRANCH_NOT_FOUND');
        return true;
      },
    );
  });
});
