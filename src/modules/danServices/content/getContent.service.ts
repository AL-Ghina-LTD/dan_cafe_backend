import { buildListPagination } from '../../orders/listPagination';
import { DanServicesError } from '../errors';
import {
  DAN_SERVICES_BUSINESS,
  DAN_SERVICES_CORNER_CHOICES,
  DAN_SERVICES_CORNERS,
  DAN_SERVICES_CROPS,
  DAN_SERVICES_CROPS_PAGE,
  DAN_SERVICES_HOSPITALITY,
  DAN_SERVICES_HUB,
  DAN_SERVICES_PACKAGES,
  DAN_SERVICES_ROASTERY,
  findCornerById,
  findCropById,
  findPackageById,
} from './catalogues';
import { CONCEPT_NOTICE, HOSPITALITY_NOTICE } from './notices';

function paginate<T>(items: readonly T[], page: number, limit: number) {
  const total = items.length;
  const pagination = buildListPagination(page, limit, total);
  const start = (page - 1) * limit;
  return {
    items: items.slice(start, start + limit),
    pagination,
  };
}

export function getDanServicesHub() {
  return DAN_SERVICES_HUB;
}

export function getDanServicesBusiness() {
  return DAN_SERVICES_BUSINESS;
}

export function getDanServicesRoastery() {
  return DAN_SERVICES_ROASTERY;
}

export function listDanServicesCrops(page: number, limit: number) {
  const { items, pagination } = paginate(DAN_SERVICES_CROPS, page, limit);
  return {
    ...DAN_SERVICES_CROPS_PAGE,
    crops: items,
    pagination,
  };
}

export function getDanServicesCropById(id: string) {
  const crop = findCropById(id);
  if (!crop) {
    throw new DanServicesError('NOT_FOUND', 404, 'Crop not found');
  }
  return crop;
}

export function getDanServicesHospitality() {
  return DAN_SERVICES_HOSPITALITY;
}

export function listDanServicesCorners(page: number, limit: number) {
  const { items, pagination } = paginate(DAN_SERVICES_CORNERS, page, limit);
  return {
    notice: HOSPITALITY_NOTICE,
    conceptNotice: CONCEPT_NOTICE,
    corners: items,
    pagination,
  };
}

export function getDanServicesCornerById(id: string) {
  const corner = findCornerById(id);
  if (!corner) {
    throw new DanServicesError('NOT_FOUND', 404, 'Corner not found');
  }
  return corner;
}

export function listDanServicesCornerChoices() {
  return { choices: DAN_SERVICES_CORNER_CHOICES };
}

export function listDanServicesPackages(page: number, limit: number) {
  const { items, pagination } = paginate(DAN_SERVICES_PACKAGES, page, limit);
  return {
    notice: HOSPITALITY_NOTICE,
    conceptNotice: CONCEPT_NOTICE,
    packages: items,
    pagination,
  };
}

export function getDanServicesPackageById(id: string) {
  const pkg = findPackageById(id);
  if (!pkg) {
    throw new DanServicesError('NOT_FOUND', 404, 'Package not found');
  }
  return pkg;
}
