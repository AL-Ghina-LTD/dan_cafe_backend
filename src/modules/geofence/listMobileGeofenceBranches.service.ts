import { BranchStatus, type PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';

import { readBranchGeoPoint } from '../branches/branchGeo';
import type { MobileGeofenceBranchPublic } from './geofenceConfig.dto';

export async function listMobileGeofenceBranches(
  organizationPrisma: OrganizationPrismaClient,
): Promise<MobileGeofenceBranchPublic[]> {
  const rows = await organizationPrisma.branch.findMany({
    where: { status: BranchStatus.ACTIVE },
    orderBy: [{ sortOrder: 'asc' }, { nameEn: 'asc' }, { createdAt: 'asc' }],
    select: {
      id: true,
      nameEn: true,
      nameAr: true,
      latitude: true,
      longitude: true,
    },
  });

  const branches: MobileGeofenceBranchPublic[] = [];
  for (const row of rows) {
    const geo = readBranchGeoPoint({
      latitude: row.latitude,
      longitude: row.longitude,
    });
    if (!geo) {
      continue;
    }
    branches.push({
      id: row.id,
      nameEn: row.nameEn,
      nameAr: row.nameAr,
      latitude: geo.latitude,
      longitude: geo.longitude,
    });
  }
  return branches;
}