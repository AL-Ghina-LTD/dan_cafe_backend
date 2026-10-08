import type { Branch, BranchOpeningHour, PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';
import { BranchStatus } from '@prisma/client-organization';

import { haversineDistanceKm, roundDistanceKm } from '../../utils/geo.utils';
import { readBranchGeoPoint, type CustomerGeoPoint } from './branchGeo';
import {
  toBranchPublic,
  type BranchPublic,
  type BranchPublicWithDistance,
} from './branchDto';

const openingHoursInclude = {
  openingHours: {
    orderBy: { dayOfWeek: 'asc' as const },
  },
};

const defaultListOrderBy = [{ sortOrder: 'asc' as const }, { nameEn: 'asc' as const }, { createdAt: 'asc' as const }];

export interface ListActiveBranchesInput {
  organizationPrisma: OrganizationPrismaClient;
  customerLocation?: CustomerGeoPoint;
}

export interface ListActiveBranchesResult {
  branches: BranchPublic[] | BranchPublicWithDistance[];
}

type BranchRow = Branch & { openingHours: BranchOpeningHour[] };

function defaultBranchSort(a: BranchRow, b: BranchRow): number {
  if (a.sortOrder !== b.sortOrder) {
    return a.sortOrder - b.sortOrder;
  }
  const nameCompare = a.nameEn.localeCompare(b.nameEn);
  if (nameCompare !== 0) {
    return nameCompare;
  }
  if (a.createdAt.getTime() !== b.createdAt.getTime()) {
    return a.createdAt.getTime() - b.createdAt.getTime();
  }
  return a.id.localeCompare(b.id);
}

function sortBranchesByDistance(
  rows: BranchRow[],
  customerLocation: CustomerGeoPoint,
): BranchPublicWithDistance[] {
  type Ranked = {
    branch: BranchRow;
    distanceKm: number | null;
    hasDistance: boolean;
  };

  const ranked: Ranked[] = rows.map((branch) => {
    const geo = readBranchGeoPoint(branch);
    if (!geo) {
      return { branch, distanceKm: null, hasDistance: false };
    }
    const rawKm = haversineDistanceKm(
      customerLocation.latitude,
      customerLocation.longitude,
      geo.latitude,
      geo.longitude,
    );
    return { branch, distanceKm: roundDistanceKm(rawKm), hasDistance: true };
  });

  ranked.sort((a, b) => {
    if (a.hasDistance && b.hasDistance) {
      const dist = a.distanceKm! - b.distanceKm!;
      if (dist !== 0) {
        return dist;
      }
    } else if (a.hasDistance !== b.hasDistance) {
      return a.hasDistance ? -1 : 1;
    }
    return defaultBranchSort(a.branch, b.branch);
  });

  return ranked.map(({ branch, distanceKm }) => ({
    ...toBranchPublic(branch),
    distanceKm,
  }));
}

export async function listActiveBranches(
  input: ListActiveBranchesInput,
): Promise<ListActiveBranchesResult> {
  const rows = await input.organizationPrisma.branch.findMany({
    where: { status: BranchStatus.ACTIVE },
    orderBy: defaultListOrderBy,
    include: openingHoursInclude,
  });

  if (input.customerLocation) {
    return {
      branches: sortBranchesByDistance(rows, input.customerLocation),
    };
  }

  return {
    branches: rows.map(toBranchPublic),
  };
}
