import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';
import { BranchStatus } from '@prisma/client-organization';

import { listActiveBranches } from './listBranches.service';

function createMockPrisma(rows: Array<Record<string, unknown>>): OrganizationPrismaClient {
  return {
    branch: {
      findMany: async (args: {
        where: { status: BranchStatus };
        orderBy: unknown;
        include: unknown;
      }) => {
        assert.equal(args.where.status, BranchStatus.ACTIVE);
        return rows;
      },
    },
  } as unknown as OrganizationPrismaClient;
}

describe('listActiveBranches', () => {
  it('returns active branches ordered with opening hours', async () => {
    const prisma = createMockPrisma([
      {
        id: 'b1',
        code: 'DEV-SAMPLE',
        nameEn: 'Dev Branch',
        nameAr: '??? ??????',
        descriptionEn: null,
        descriptionAr: null,
        phone: null,
        email: null,
        addressEn: 'Dev address',
        addressAr: '?????',
        cityEn: 'Riyadh',
        cityAr: '??????',
        latitude: { toNumber: () => 24.7136 },
        longitude: { toNumber: () => 46.6753 },
        timezone: 'Asia/Riyadh',
        status: BranchStatus.ACTIVE,
        isPickupEnabled: true,
        sortOrder: 0,
        openingHours: [
          {
            dayOfWeek: 0,
            isClosed: false,
            openTime: new Date('1970-01-01T09:00:00.000Z'),
            closeTime: new Date('1970-01-01T22:00:00.000Z'),
          },
        ],
      },
    ]);

    const result = await listActiveBranches({ organizationPrisma: prisma });
    assert.equal(result.branches.length, 1);
    assert.equal(result.branches[0]?.code, 'DEV-SAMPLE');
    assert.equal(result.branches[0]?.openingHours.length, 1);
    assert.equal(result.branches[0]?.openingHours[0]?.openTime, '09:00:00');
  });
});
