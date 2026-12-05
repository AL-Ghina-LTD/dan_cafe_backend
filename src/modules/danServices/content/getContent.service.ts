import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';

import { buildListPagination } from '../../orders/listPagination';
import { DanServicesError } from '../errors';
import {
  toCropsPageDto,
  toCustomerCornerChoiceDto,
  toCustomerCornerDto,
  toCustomerCropDto,
  toCustomerPackageDto,
  toCustomerRoasteryDto,
} from '../catalogue/catalogueDto';
import {
  findActiveCornerById,
  findActiveCropById,
  findActivePackageById,
  getActiveRoastery,
  getCropsPage,
  listActiveCornerChoices,
  listActiveCorners,
  listActiveCrops,
  listActivePackages,
} from '../catalogue/catalogueRepository';
import {
  DAN_SERVICES_BUSINESS_STATIC,
  DAN_SERVICES_HOSPITALITY_STATIC,
  DAN_SERVICES_HUB_STATIC,
} from './staticHubContent';

export function getDanServicesHub() {
  return DAN_SERVICES_HUB_STATIC;
}

export function getDanServicesBusiness() {
  return DAN_SERVICES_BUSINESS_STATIC;
}

export async function getDanServicesRoastery(organizationPrisma: OrganizationPrismaClient) {
  const { roastery, hours, hoursDisplay } = await getActiveRoastery(organizationPrisma);
  return toCustomerRoasteryDto(roastery, hours, hoursDisplay);
}

export async function listDanServicesCrops(
  organizationPrisma: OrganizationPrismaClient,
  page: number,
  limit: number,
) {
  const { total, rows } = await listActiveCrops(organizationPrisma, (page - 1) * limit, limit);
  const cropsPage = await getCropsPage(organizationPrisma);
  return {
    ...toCropsPageDto(cropsPage),
    crops: rows.map(toCustomerCropDto),
    pagination: buildListPagination(page, limit, total),
  };
}

export async function getDanServicesCropById(
  organizationPrisma: OrganizationPrismaClient,
  id: string,
) {
  const crop = await findActiveCropById(organizationPrisma, id);
  if (!crop) {
    throw new DanServicesError('NOT_FOUND', 404, 'Crop not found');
  }
  return toCustomerCropDto(crop);
}

export function getDanServicesHospitality() {
  return DAN_SERVICES_HOSPITALITY_STATIC;
}

export async function listDanServicesCorners(
  organizationPrisma: OrganizationPrismaClient,
  page: number,
  limit: number,
) {
  const { total, rows } = await listActiveCorners(organizationPrisma, (page - 1) * limit, limit);
  const hospitality = getDanServicesHospitality();
  return {
    noticeEn: hospitality.noticeEn,
    noticeAr: hospitality.noticeAr,
    conceptNoticeEn: hospitality.conceptNoticeEn,
    conceptNoticeAr: hospitality.conceptNoticeAr,
    corners: rows.map(toCustomerCornerDto),
    pagination: buildListPagination(page, limit, total),
  };
}

export async function getDanServicesCornerById(
  organizationPrisma: OrganizationPrismaClient,
  id: string,
) {
  const corner = await findActiveCornerById(organizationPrisma, id);
  if (!corner) {
    throw new DanServicesError('NOT_FOUND', 404, 'Corner not found');
  }
  return toCustomerCornerDto(corner);
}

export async function listDanServicesCornerChoices(organizationPrisma: OrganizationPrismaClient) {
  const choices = await listActiveCornerChoices(organizationPrisma);
  return { choices: choices.map(toCustomerCornerChoiceDto) };
}

export async function listDanServicesPackages(
  organizationPrisma: OrganizationPrismaClient,
  page: number,
  limit: number,
) {
  const { total, rows } = await listActivePackages(organizationPrisma, (page - 1) * limit, limit);
  const hospitality = getDanServicesHospitality();
  return {
    noticeEn: hospitality.noticeEn,
    noticeAr: hospitality.noticeAr,
    conceptNoticeEn: hospitality.conceptNoticeEn,
    conceptNoticeAr: hospitality.conceptNoticeAr,
    packages: rows.map(toCustomerPackageDto),
    pagination: buildListPagination(page, limit, total),
  };
}

export async function getDanServicesPackageById(
  organizationPrisma: OrganizationPrismaClient,
  id: string,
) {
  const row = await findActivePackageById(organizationPrisma, id);
  if (!row) {
    throw new DanServicesError('NOT_FOUND', 404, 'Package not found');
  }
  return toCustomerPackageDto(row);
}

/** @deprecated Tests may import legacy sync helpers — use repository instead. */
export async function findCropById(organizationPrisma: OrganizationPrismaClient, id: string) {
  const row = await findActiveCropById(organizationPrisma, id, { allowInactive: true });
  if (!row) return null;
  return {
    id: row.id,
    name: row.nameEn,
    nameEn: row.nameEn,
    price: row.price.toString(),
  };
}

export async function findCornerById(organizationPrisma: OrganizationPrismaClient, id: string) {
  const row = await findActiveCornerById(organizationPrisma, id, { allowInactive: true });
  if (!row) return null;
  return {
    id: row.id,
    name: row.nameEn,
    price: row.price.toString(),
  };
}

export async function findPackageById(organizationPrisma: OrganizationPrismaClient, id: string) {
  const row = await organizationPrisma.danServicePackage.findUnique({ where: { id } });
  if (!row) return null;
  return {
    id: row.id,
    name: row.nameEn,
    price: row.price.toString(),
    cornerId: row.cornerId,
  };
}