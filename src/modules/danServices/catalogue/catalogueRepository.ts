import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';

import { DanServicesError } from '../errors';
import { seedDanServicesCatalogue } from './seedCatalogue';

const ROASTERY_ID = 'roastery';

async function ensureSeeded(organizationPrisma: OrganizationPrismaClient) {
  const count = await organizationPrisma.danServiceCrop.count();
  if (count === 0) {
    await seedDanServicesCatalogue(organizationPrisma);
  }
}

export async function findActiveCropById(
  organizationPrisma: OrganizationPrismaClient,
  id: string,
  options?: { allowInactive?: boolean },
) {
  await ensureSeeded(organizationPrisma);
  const row = await organizationPrisma.danServiceCrop.findUnique({ where: { id } });
  if (!row) return null;
  if (!row.isActive && !options?.allowInactive) return null;
  return row;
}

export async function findCropByIdForValidation(
  organizationPrisma: OrganizationPrismaClient,
  id: string,
) {
  return findActiveCropById(organizationPrisma, id);
}

export async function findActiveCornerById(
  organizationPrisma: OrganizationPrismaClient,
  id: string,
  options?: { allowInactive?: boolean },
) {
  await ensureSeeded(organizationPrisma);
  const row = await organizationPrisma.danServiceCorner.findUnique({ where: { id } });
  if (!row) return null;
  if (!row.isActive && !options?.allowInactive) return null;
  return row;
}

export async function findActivePackageById(
  organizationPrisma: OrganizationPrismaClient,
  id: string,
) {
  await ensureSeeded(organizationPrisma);
  const row = await organizationPrisma.danServicePackage.findUnique({ where: { id } });
  if (!row || !row.isActive) return null;
  return row;
}

export async function isActiveCornerChoiceId(
  organizationPrisma: OrganizationPrismaClient,
  id: string,
): Promise<boolean> {
  await ensureSeeded(organizationPrisma);
  const row = await organizationPrisma.danServiceCornerChoice.findUnique({ where: { id } });
  return row !== null && row.isActive;
}

export async function listActiveCrops(
  organizationPrisma: OrganizationPrismaClient,
  skip: number,
  take: number,
) {
  await ensureSeeded(organizationPrisma);
  const where = { isActive: true };
  const [total, rows] = await Promise.all([
    organizationPrisma.danServiceCrop.count({ where }),
    organizationPrisma.danServiceCrop.findMany({
      where,
      orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
      skip,
      take,
    }),
  ]);
  return { total, rows };
}

export async function listActiveCorners(
  organizationPrisma: OrganizationPrismaClient,
  skip: number,
  take: number,
) {
  await ensureSeeded(organizationPrisma);
  const where = { isActive: true };
  const [total, rows] = await Promise.all([
    organizationPrisma.danServiceCorner.count({ where }),
    organizationPrisma.danServiceCorner.findMany({
      where,
      orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
      skip,
      take,
    }),
  ]);
  return { total, rows };
}

export async function listActivePackages(
  organizationPrisma: OrganizationPrismaClient,
  skip: number,
  take: number,
) {
  await ensureSeeded(organizationPrisma);
  const where = { isActive: true };
  const [total, rows] = await Promise.all([
    organizationPrisma.danServicePackage.count({ where }),
    organizationPrisma.danServicePackage.findMany({
      where,
      orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
      skip,
      take,
    }),
  ]);
  return { total, rows };
}

export async function listActiveCornerChoices(organizationPrisma: OrganizationPrismaClient) {
  await ensureSeeded(organizationPrisma);
  return organizationPrisma.danServiceCornerChoice.findMany({
    where: { isActive: true },
    orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
  });
}

export async function getCropsPage(organizationPrisma: OrganizationPrismaClient) {
  await ensureSeeded(organizationPrisma);
  return organizationPrisma.danServiceCropsPage.findUniqueOrThrow({
    where: { id: 'crops-page' },
  });
}

export async function getActiveRoastery(organizationPrisma: OrganizationPrismaClient) {
  await ensureSeeded(organizationPrisma);
  const roastery = await organizationPrisma.danServiceRoastery.findUnique({
    where: { id: ROASTERY_ID },
  });
  if (!roastery || !roastery.isActive) {
    throw new DanServicesError('NOT_FOUND', 404, 'Roastery not found');
  }
  const [hours, hoursDisplay] = await Promise.all([
    organizationPrisma.danServiceRoasteryHour.findMany({
      where: { roasteryId: ROASTERY_ID },
      orderBy: { sortOrder: 'asc' },
    }),
    organizationPrisma.danServiceRoasteryHoursDisplayLine.findMany({
      where: { roasteryId: ROASTERY_ID },
      orderBy: { sortOrder: 'asc' },
    }),
  ]);
  return { roastery, hours, hoursDisplay };
}