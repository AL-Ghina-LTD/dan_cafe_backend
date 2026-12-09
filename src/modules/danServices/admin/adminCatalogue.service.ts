import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';
import { Prisma } from '@prisma/client-organization';

import { DanServicesError } from '../errors';
import {
  toAdminRoasteryDto,
  toCropsPageDto,
  toCustomerCornerChoiceDto,
  toCustomerCornerDto,
  toCustomerCropDto,
  toCustomerPackageDto,
} from '../catalogue/catalogueDto';
import { buildRoasteryScalarUpdate } from './roasteryUpdate';
import { getActiveRoastery, getCropsPage } from '../catalogue/catalogueRepository';
import { buildListPagination, normalizeListLimit, normalizeListPage } from '../../orders/listPagination';

export async function adminGetRoastery(organizationPrisma: OrganizationPrismaClient) {
  const { roastery, hours, hoursDisplay } = await getActiveRoastery(organizationPrisma);
  return toAdminRoasteryDto(roastery, hours, hoursDisplay);
}

type RoasteryHourInput = {
  day: string;
  closed: boolean;
  open?: string | null;
  close?: string | null;
  sortOrder?: number;
};

type RoasteryDisplayLineInput = {
  textEn: string;
  textAr: string;
  sortOrder?: number;
};

export async function adminUpdateRoastery(
  organizationPrisma: OrganizationPrismaClient,
  body: Record<string, unknown>,
) {
  const id = 'roastery';
  const { hours: hoursInput, hoursDisplayLines: displayInput, ...rest } = body as Record<
    string,
    unknown
  > & {
    hours?: RoasteryHourInput[];
    hoursDisplayLines?: RoasteryDisplayLineInput[];
  };

  const scalarUpdate = buildRoasteryScalarUpdate(rest);

  await organizationPrisma.$transaction(async (tx) => {
    if (Object.keys(scalarUpdate).length > 0) {
      await tx.danServiceRoastery.update({
        where: { id },
        data: scalarUpdate,
      });
    }

    if (Object.prototype.hasOwnProperty.call(body, 'hours') && Array.isArray(hoursInput)) {
      for (const row of hoursInput) {
        await tx.danServiceRoasteryHour.upsert({
          where: { roasteryId_day: { roasteryId: id, day: row.day as never } },
          create: {
            roasteryId: id,
            day: row.day as never,
            closed: row.closed,
            open: row.closed ? null : row.open ?? null,
            close: row.closed ? null : row.close ?? null,
            sortOrder: row.sortOrder ?? 0,
          },
          update: {
            closed: row.closed,
            open: row.closed ? null : row.open ?? null,
            close: row.closed ? null : row.close ?? null,
            sortOrder: row.sortOrder ?? 0,
          },
        });
      }
    }

    if (
      Object.prototype.hasOwnProperty.call(body, 'hoursDisplayLines') &&
      Array.isArray(displayInput)
    ) {
      await tx.danServiceRoasteryHoursDisplayLine.deleteMany({ where: { roasteryId: id } });
      if (displayInput.length > 0) {
        await tx.danServiceRoasteryHoursDisplayLine.createMany({
          data: displayInput.map((line, index) => ({
            roasteryId: id,
            textEn: line.textEn,
            textAr: line.textAr,
            sortOrder: line.sortOrder ?? index,
          })),
        });
      }
    }
  });

  return adminGetRoastery(organizationPrisma);
}

export async function adminListCrops(
  organizationPrisma: OrganizationPrismaClient,
  page: number,
  limit: number,
) {
  const [total, rows] = await Promise.all([
    organizationPrisma.danServiceCrop.count(),
    organizationPrisma.danServiceCrop.findMany({
      orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
      skip: (page - 1) * limit,
      take: limit,
    }),
  ]);
  return {
    crops: rows.map((row) => ({ ...toCustomerCropDto(row), isActive: row.isActive, sortOrder: row.sortOrder })),
    pagination: buildListPagination(page, limit, total),
  };
}

export async function adminUpsertCrop(
  organizationPrisma: OrganizationPrismaClient,
  id: string,
  data: Prisma.DanServiceCropCreateInput,
) {
  const { id: _omit, ...rest } = data;
  const row = await organizationPrisma.danServiceCrop.upsert({
    where: { id },
    create: { ...rest, id },
    update: rest,
  });
  return { ...toCustomerCropDto(row), isActive: row.isActive, sortOrder: row.sortOrder };
}

export async function adminPatchCropStatus(
  organizationPrisma: OrganizationPrismaClient,
  id: string,
  isActive: boolean,
) {
  const row = await organizationPrisma.danServiceCrop.update({
    where: { id },
    data: { isActive },
  });
  return { ...toCustomerCropDto(row), isActive: row.isActive, sortOrder: row.sortOrder };
}

export async function adminListCorners(
  organizationPrisma: OrganizationPrismaClient,
  page: number,
  limit: number,
) {
  const [total, rows] = await Promise.all([
    organizationPrisma.danServiceCorner.count(),
    organizationPrisma.danServiceCorner.findMany({
      orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
      skip: (page - 1) * limit,
      take: limit,
    }),
  ]);
  return {
    corners: rows.map((row) => ({
      ...toCustomerCornerDto(row),
      isActive: row.isActive,
      sortOrder: row.sortOrder,
    })),
    pagination: buildListPagination(page, limit, total),
  };
}

export async function adminUpsertCorner(
  organizationPrisma: OrganizationPrismaClient,
  id: string,
  data: Prisma.DanServiceCornerCreateInput,
) {
  const { id: _omit, ...rest } = data;
  const row = await organizationPrisma.danServiceCorner.upsert({
    where: { id },
    create: { ...rest, id },
    update: rest,
  });
  return { ...toCustomerCornerDto(row), isActive: row.isActive, sortOrder: row.sortOrder };
}

export async function adminPatchCornerStatus(
  organizationPrisma: OrganizationPrismaClient,
  id: string,
  isActive: boolean,
) {
  const row = await organizationPrisma.danServiceCorner.update({
    where: { id },
    data: { isActive },
  });
  return { ...toCustomerCornerDto(row), isActive: row.isActive, sortOrder: row.sortOrder };
}

export async function adminListCornerChoices(organizationPrisma: OrganizationPrismaClient) {
  const rows = await organizationPrisma.danServiceCornerChoice.findMany({
    orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
  });
  return {
    choices: rows.map((row) => ({
      ...toCustomerCornerChoiceDto(row),
      isActive: row.isActive,
      sortOrder: row.sortOrder,
    })),
  };
}

export async function adminUpsertCornerChoice(
  organizationPrisma: OrganizationPrismaClient,
  id: string,
  data: Prisma.DanServiceCornerChoiceCreateInput,
) {
  const { id: _omit, ...rest } = data;
  const row = await organizationPrisma.danServiceCornerChoice.upsert({
    where: { id },
    create: { ...rest, id },
    update: rest,
  });
  return {
    ...toCustomerCornerChoiceDto(row),
    isActive: row.isActive,
    sortOrder: row.sortOrder,
  };
}

export async function adminPatchCornerChoiceStatus(
  organizationPrisma: OrganizationPrismaClient,
  id: string,
  isActive: boolean,
) {
  const row = await organizationPrisma.danServiceCornerChoice.update({
    where: { id },
    data: { isActive },
  });
  return {
    ...toCustomerCornerChoiceDto(row),
    isActive: row.isActive,
    sortOrder: row.sortOrder,
  };
}

export async function adminListPackages(
  organizationPrisma: OrganizationPrismaClient,
  page: number,
  limit: number,
) {
  const [total, rows] = await Promise.all([
    organizationPrisma.danServicePackage.count(),
    organizationPrisma.danServicePackage.findMany({
      orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
      skip: (page - 1) * limit,
      take: limit,
    }),
  ]);
  return {
    packages: rows.map((row) => ({
      ...toCustomerPackageDto(row),
      isActive: row.isActive,
      sortOrder: row.sortOrder,
    })),
    pagination: buildListPagination(page, limit, total),
  };
}

export async function adminUpsertPackage(
  organizationPrisma: OrganizationPrismaClient,
  id: string,
  data: Prisma.DanServicePackageCreateInput,
) {
  const body = data as Prisma.DanServicePackageCreateInput & { cornerId?: string };
  const cornerId = body.cornerId ?? body.corner?.connect?.id;
  if (!cornerId) {
    throw new DanServicesError('VALIDATION_ERROR', 400, 'cornerId is required', {
      cornerId: 'cornerId is required',
    });
  }
  const corner = await organizationPrisma.danServiceCorner.findUnique({ where: { id: cornerId } });
  if (!corner) {
    throw new DanServicesError('VALIDATION_ERROR', 400, 'Unknown cornerId', {
      cornerId: 'cornerId must reference an existing corner',
    });
  }
  const { id: _omit, cornerId: _cornerId, corner: _corner, ...rest } = body;
  const cornerConnect = { corner: { connect: { id: cornerId } } };
  const row = await organizationPrisma.danServicePackage.upsert({
    where: { id },
    create: { ...rest, id, ...cornerConnect },
    update: { ...rest, ...cornerConnect },
  });
  return { ...toCustomerPackageDto(row), isActive: row.isActive, sortOrder: row.sortOrder };
}

export async function adminPatchPackageStatus(
  organizationPrisma: OrganizationPrismaClient,
  id: string,
  isActive: boolean,
) {
  const row = await organizationPrisma.danServicePackage.update({
    where: { id },
    data: { isActive },
  });
  return { ...toCustomerPackageDto(row), isActive: row.isActive, sortOrder: row.sortOrder };
}

export async function adminGetCropsPage(organizationPrisma: OrganizationPrismaClient) {
  const row = await getCropsPage(organizationPrisma);
  return toCropsPageDto(row);
}

export async function adminUpdateCropsPage(
  organizationPrisma: OrganizationPrismaClient,
  body: { titleEn: string; titleAr: string; headlineEn: string; headlineAr: string },
) {
  const row = await organizationPrisma.danServiceCropsPage.update({
    where: { id: 'crops-page' },
    data: body,
  });
  return toCropsPageDto(row);
}