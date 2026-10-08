import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';
import { BranchStatus } from '@prisma/client-organization';

import { listActiveBranches } from './listBranches.service';

const customerRiyadh = { latitude: 24.7136, longitude: 46.6753 };

function branchRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'b1',
    code: 'BR-A',
    nameEn: 'Branch A',
    nameAr: 'A',
    descriptionEn: null,
    descriptionAr: null,
    phone: null,
    email: null,
    addressEn: 'Addr',
    addressAr: 'Addr',
    cityEn: 'Riyadh',
    cityAr: 'Riyadh',
    latitude: { toNumber: () => 24.7136 },
    longitude: { toNumber: () => 46.6753 },
    timezone: 'Asia/Riyadh',
    status: BranchStatus.ACTIVE,
    isPickupEnabled: true,
    sortOrder: 0,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    openingHours: [],
    ...overrides,
  };
}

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
  it('returns active branches ordered with opening hours when no customer location', async () => {
    const prisma = createMockPrisma([
      branchRow({
        code: 'DEV-SAMPLE',
        nameEn: 'Dev Branch',
        openingHours: [
          {
            dayOfWeek: 0,
            isClosed: false,
            openTime: new Date('1970-01-01T09:00:00.000Z'),
            closeTime: new Date('1970-01-01T22:00:00.000Z'),
          },
        ],
      }),
    ]);

    const result = await listActiveBranches({ organizationPrisma: prisma });
    assert.equal(result.branches.length, 1);
    assert.equal(result.branches[0]?.code, 'DEV-SAMPLE');
    assert.equal((result.branches[0] as { distanceKm?: number }).distanceKm, undefined);
    assert.equal(result.branches[0]?.openingHours.length, 1);
    assert.equal(result.branches[0]?.openingHours[0]?.openTime, '09:00:00');
  });

  it('sorts nearest-first and adds distanceKm when customer location is provided', async () => {
    const prisma = createMockPrisma([
      branchRow({
        id: 'far',
        code: 'FAR',
        nameEn: 'Far Branch',
        sortOrder: 0,
        latitude: { toNumber: () => 24.9 },
        longitude: { toNumber: () => 46.9 },
      }),
      branchRow({
        id: 'near',
        code: 'NEAR',
        nameEn: 'Near Branch',
        sortOrder: 5,
        latitude: { toNumber: () => 24.714 },
        longitude: { toNumber: () => 46.676 },
      }),
    ]);

    const result = await listActiveBranches({
      organizationPrisma: prisma,
      customerLocation: customerRiyadh,
    });

    assert.equal(result.branches.length, 2);
    assert.equal(result.branches[0]?.code, 'NEAR');
    assert.equal(result.branches[1]?.code, 'FAR');
    const nearKm = (result.branches[0] as { distanceKm: number }).distanceKm;
    const farKm = (result.branches[1] as { distanceKm: number }).distanceKm;
    assert.ok(nearKm < farKm);
    assert.ok(nearKm < 5);
    assert.ok(farKm > 10);
  });

  it('places branches without coordinates after distance-ranked branches with distanceKm null', async () => {
    const prisma = createMockPrisma([
      branchRow({
        id: 'no-geo',
        code: 'NO-GEO',
        nameEn: 'No Geo',
        sortOrder: 0,
        latitude: { toNumber: () => Number.NaN },
        longitude: { toNumber: () => Number.NaN },
      }),
      branchRow({
        id: 'near',
        code: 'NEAR',
        nameEn: 'Near Branch',
        sortOrder: 99,
      }),
    ]);

    const result = await listActiveBranches({
      organizationPrisma: prisma,
      customerLocation: customerRiyadh,
    });

    assert.equal(result.branches[0]?.code, 'NEAR');
    assert.equal(result.branches[1]?.code, 'NO-GEO');
    assert.equal((result.branches[1] as { distanceKm: null }).distanceKm, null);
  });

  it('uses deterministic tie-breakers for equal distance', async () => {
    const prisma = createMockPrisma([
      branchRow({
        id: 'b2',
        code: 'B-B',
        nameEn: 'Beta',
        sortOrder: 1,
        createdAt: new Date('2026-02-01T00:00:00.000Z'),
      }),
      branchRow({
        id: 'b1',
        code: 'B-A',
        nameEn: 'Alpha',
        sortOrder: 0,
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
      }),
    ]);

    const result = await listActiveBranches({
      organizationPrisma: prisma,
      customerLocation: customerRiyadh,
    });

    assert.equal(result.branches[0]?.code, 'B-A');
    assert.equal(result.branches[1]?.code, 'B-B');
  });
});
