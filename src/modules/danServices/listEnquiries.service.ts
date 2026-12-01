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

export async function listStaffDanServiceEnquiries(input: {
  organizationPrisma: OrganizationPrismaClient;
  page?: number;
  limit?: number;
  type?: DanServiceEnquiryType;
  status?: DanServiceEnquiryStatus;
}) {
  const page = normalizeListPage(input.page);
  const limit = normalizeListLimit(input.limit, MAX_LIMIT, DEFAULT_LIMIT);
  const where: Prisma.DanServiceEnquiryWhereInput = {};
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
  return toDanServiceEnquiryPublic(row);
}

export async function patchStaffDanServiceEnquiryStatus(input: {
  organizationPrisma: OrganizationPrismaClient;
  enquiryId: string;
  status: 'IN_REVIEW' | 'CLOSED';
}) {
  const existing = await input.organizationPrisma.danServiceEnquiry.findFirst({
    where: { id: input.enquiryId },
    select: { id: true },
  });
  if (!existing) {
    throw new DanServicesError('NOT_FOUND', 404, 'Enquiry not found');
  }
  const row = await input.organizationPrisma.danServiceEnquiry.update({
    where: { id: input.enquiryId },
    data: { status: input.status },
  });
  return toDanServiceEnquiryPublic(row);
}
