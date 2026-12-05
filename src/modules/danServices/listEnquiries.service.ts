import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';
import type {
  DanServiceEnquiryStatus,
  DanServiceEnquiryType,
  Prisma,
} from '@prisma/client-organization';

import { buildListPagination, normalizeListLimit, normalizeListPage } from '../orders/listPagination';
import { DanServicesError } from './errors';
import { toDanServiceEnquiryPublic } from './enquiryDto';

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 50;

export async function listCustomerDanServiceEnquiries(input: {
  organizationPrisma: OrganizationPrismaClient;
  customerUserId: string;
  page?: number;
  limit?: number;
  type?: DanServiceEnquiryType;
  status?: DanServiceEnquiryStatus;
}) {
  const page = normalizeListPage(input.page);
  const limit = normalizeListLimit(input.limit, MAX_LIMIT, DEFAULT_LIMIT);
  const where: Prisma.DanServiceEnquiryWhereInput = {
    customerUserId: input.customerUserId,
  };
  if (input.type) where.type = input.type;
  if (input.status) where.status = input.status;

  const [total, rows] = await Promise.all([
    input.organizationPrisma.danServiceEnquiry.count({ where }),
    input.organizationPrisma.danServiceEnquiry.findMany({
      where,
      orderBy: { submittedAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
    }),
  ]);

  return {
    enquiries: rows.map(toDanServiceEnquiryPublic),
    pagination: buildListPagination(page, limit, total),
  };
}

export async function getCustomerDanServiceEnquiryById(input: {
  organizationPrisma: OrganizationPrismaClient;
  customerUserId: string;
  enquiryId: string;
}) {
  const row = await input.organizationPrisma.danServiceEnquiry.findFirst({
    where: { id: input.enquiryId, customerUserId: input.customerUserId },
  });
  if (!row) {
    throw new DanServicesError('NOT_FOUND', 404, 'Enquiry not found');
  }
  return toDanServiceEnquiryPublic(row);
}

function buildStaffSearchWhere(search?: string): Prisma.DanServiceEnquiryWhereInput | undefined {
  const q = search?.trim();
  if (!q) return undefined;
  const phoneNeedle = q.replace(/[\s-]/g, '');
  return {
    OR: [
      { reference: { contains: q, mode: 'insensitive' } },
      { fullName: { contains: q, mode: 'insensitive' } },
      ...(phoneNeedle.length > 0
        ? [{ phoneE164: { contains: phoneNeedle } }]
        : []),
    ],
  };
}

async function resolveDrinkProducts(
  organizationPrisma: OrganizationPrismaClient,
  drinkProductIds: string[] | null | undefined,
) {
  if (!drinkProductIds?.length) return [];
  const products = await organizationPrisma.product.findMany({
    where: { id: { in: drinkProductIds } },
    select: { id: true, nameEn: true, nameAr: true },
  });
  const byId = new Map(products.map((p) => [p.id, p]));
  return drinkProductIds
    .map((id) => byId.get(id))
    .filter((p): p is NonNullable<typeof p> => p !== undefined)
    .map((p) => ({ id: p.id, nameEn: p.nameEn, nameAr: p.nameAr }));
}

export async function listStaffDanServiceEnquiries(input: {
  organizationPrisma: OrganizationPrismaClient;
  page?: number;
  limit?: number;
  type?: DanServiceEnquiryType;
  status?: DanServiceEnquiryStatus;
  search?: string;
}) {
  const page = normalizeListPage(input.page);
  const limit = normalizeListLimit(input.limit, MAX_LIMIT, DEFAULT_LIMIT);
  const clauses: Prisma.DanServiceEnquiryWhereInput[] = [];
  if (input.type) clauses.push({ type: input.type });
  if (input.status) clauses.push({ status: input.status });
  const searchWhere = buildStaffSearchWhere(input.search);
  if (searchWhere) clauses.push(searchWhere);
  const where: Prisma.DanServiceEnquiryWhereInput =
    clauses.length > 0 ? { AND: clauses } : {};

  const [total, rows] = await Promise.all([
    input.organizationPrisma.danServiceEnquiry.count({ where }),
    input.organizationPrisma.danServiceEnquiry.findMany({
      where,
      orderBy: { submittedAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
    }),
  ]);

  return {
    enquiries: rows.map(toDanServiceEnquiryPublic),
    pagination: buildListPagination(page, limit, total),
  };
}

export async function getStaffDanServiceEnquiryById(input: {
  organizationPrisma: OrganizationPrismaClient;
  enquiryId: string;
}) {
  const row = await input.organizationPrisma.danServiceEnquiry.findFirst({
    where: { id: input.enquiryId },
  });
  if (!row) {
    throw new DanServicesError('NOT_FOUND', 404, 'Enquiry not found');
  }
  const base = toDanServiceEnquiryPublic(row);
  const drinkProducts = await resolveDrinkProducts(
    input.organizationPrisma,
    row.drinkProductIds,
  );
  return { ...base, drinkProducts };
}

export async function patchStaffDanServiceEnquiryStatus(input: {
  organizationPrisma: OrganizationPrismaClient;
  enquiryId: string;
  status: 'IN_REVIEW' | 'CLOSED';
}) {
  const existing = await input.organizationPrisma.danServiceEnquiry.findFirst({
    where: { id: input.enquiryId },
    select: { id: true, status: true },
  });
  if (!existing) {
    throw new DanServicesError('NOT_FOUND', 404, 'Enquiry not found');
  }
  if (existing.status === 'CLOSED') {
    throw new DanServicesError('VALIDATION_ERROR', 400, 'Enquiry is closed', {
      status: 'Closed enquiries cannot be updated',
    });
  }
  if (input.status === 'IN_REVIEW' && existing.status === 'IN_REVIEW') {
    throw new DanServicesError('VALIDATION_ERROR', 400, 'Status unchanged', {
      status: 'Enquiry is already in review',
    });
  }
  const row = await input.organizationPrisma.danServiceEnquiry.update({
    where: { id: input.enquiryId },
    data: { status: input.status },
  });
  const base = toDanServiceEnquiryPublic(row);
  const drinkProducts = await resolveDrinkProducts(
    input.organizationPrisma,
    row.drinkProductIds,
  );
  return { ...base, drinkProducts };
}
