import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';

import { DanServicesError } from './errors';
import {
  getCustomerDanServiceEnquiryById,
  getStaffDanServiceEnquiryById,
  listCustomerDanServiceEnquiries,
  listStaffDanServiceEnquiries,
  patchStaffDanServiceEnquiryStatus,
} from './listEnquiries.service';

const CUSTOMER_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const CUSTOMER_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const ENQUIRY_ID = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';

type EnquiryRow = {
  id: string;
  reference: string;
  type: 'SUPPLY';
  status: 'RECEIVED' | 'IN_REVIEW' | 'CLOSED';
  customerUserId: string;
  fullName: string;
  phoneE164: string;
  email: string | null;
  city: string;
  businessName: string | null;
  productsAndQuantities: string | null;
  extraDetails: null;
  ideaAndGoals: null;
  budget: null;
  franchiseTypeAndLocation: null;
  preferredRole: null;
  experience: null;
  cvUrl: null;
  quantityKg: null;
  brewingMethod: null;
  preferredCrop: null;
  occasion: null;
  venue: null;
  startsAt: Date | null;
  cupCount: null;
  drinkProductIds: string[];
  notes: null;
  cornerId: null;
  sampleSnapshot: null;
  illustrative: boolean;
  submittedAt: Date;
  updatedAt: Date;
};

function baseRow(overrides: Partial<EnquiryRow>): EnquiryRow {
  const now = new Date('2026-06-01T12:00:00.000Z');
  return {
    id: ENQUIRY_ID,
    reference: 'DS-2026-00042',
    type: 'SUPPLY',
    status: 'RECEIVED',
    customerUserId: CUSTOMER_A,
    fullName: 'Lina Al Harbi',
    phoneE164: '+966512345678',
    email: null,
    city: 'Riyadh',
    businessName: 'North Cafe',
    productsAndQuantities: 'Brazil 10 kg',
    extraDetails: null,
    ideaAndGoals: null,
    budget: null,
    franchiseTypeAndLocation: null,
    preferredRole: null,
    experience: null,
    cvUrl: null,
    quantityKg: null,
    brewingMethod: null,
    preferredCrop: null,
    occasion: null,
    venue: null,
    startsAt: null,
    cupCount: null,
    drinkProductIds: [],
    notes: null,
    cornerId: null,
    sampleSnapshot: null,
    illustrative: true,
    submittedAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function buildPrisma(rows: EnquiryRow[]) {
  let lastWhere: Record<string, unknown> | undefined;
  return {
    danServiceEnquiry: {
      count: async ({ where }: { where: Record<string, unknown> }) => {
        lastWhere = where;
        return rows.filter((row) => matchesWhere(row, where)).length;
      },
      findMany: async ({
        where,
        skip,
        take,
      }: {
        where: Record<string, unknown>;
        skip: number;
        take: number;
      }) => {
        lastWhere = where;
        const matched = rows.filter((row) => matchesWhere(row, where));
        return matched.slice(skip, skip + take);
      },
      findFirst: async ({ where }: { where: Record<string, unknown> }) =>
        rows.find((row) => matchesWhere(row, where)) ?? null,
      update: async ({
        where,
        data,
      }: {
        where: { id: string };
        data: { status: EnquiryRow['status'] };
      }) => {
        const row = rows.find((r) => r.id === where.id);
        if (!row) throw new Error('missing row');
        row.status = data.status;
        row.updatedAt = new Date();
        return row;
      },
    },
    product: {
      findMany: async () => [],
    },
    get lastWhere() {
      return lastWhere;
    },
  } as unknown as OrganizationPrismaClient & { lastWhere?: Record<string, unknown> };
}

function matchesWhere(row: EnquiryRow, where: Record<string, unknown>): boolean {
  if (typeof where.customerUserId === 'string' && row.customerUserId !== where.customerUserId) {
    return false;
  }
  if (typeof where.id === 'string' && row.id !== where.id) {
    return false;
  }
  if (typeof where.type === 'string' && row.type !== where.type) {
    return false;
  }
  if (typeof where.status === 'string' && row.status !== where.status) {
    return false;
  }
  if (where.AND && Array.isArray(where.AND)) {
    return (where.AND as Record<string, unknown>[]).every((clause) =>
      matchesWhere(row, clause),
    );
  }
  if (where.OR && Array.isArray(where.OR)) {
    return (where.OR as Record<string, unknown>[]).some((clause) => {
      if (clause.reference && typeof clause.reference === 'object') {
        const contains = (clause.reference as { contains: string }).contains;
        return row.reference.toLowerCase().includes(contains.toLowerCase());
      }
      if (clause.fullName && typeof clause.fullName === 'object') {
        const contains = (clause.fullName as { contains: string }).contains;
        return row.fullName.toLowerCase().includes(contains.toLowerCase());
      }
      if (clause.phoneE164 && typeof clause.phoneE164 === 'object') {
        const contains = (clause.phoneE164 as { contains: string }).contains;
        return row.phoneE164.includes(contains);
      }
      return false;
    });
  }
  return true;
}

describe('listCustomerDanServiceEnquiries', () => {
  let rows: EnquiryRow[];
  let prisma: ReturnType<typeof buildPrisma>;

  beforeEach(() => {
    rows = [
      baseRow({ id: '1', reference: 'DS-2026-00001', customerUserId: CUSTOMER_A }),
      baseRow({ id: '2', reference: 'DS-2026-00002', customerUserId: CUSTOMER_B }),
    ];
    prisma = buildPrisma(rows);
  });

  it('scopes list to customer user id', async () => {
    const result = await listCustomerDanServiceEnquiries({
      organizationPrisma: prisma,
      customerUserId: CUSTOMER_A,
    });
    assert.equal(result.enquiries.length, 1);
    assert.equal(result.enquiries[0]?.reference, 'DS-2026-00001');
  });

  it('paginates customer history', async () => {
    for (let i = 3; i <= 25; i += 1) {
      rows.push(
        baseRow({
          id: String(i),
          reference: `DS-2026-${String(i).padStart(5, '0')}`,
          customerUserId: CUSTOMER_A,
        }),
      );
    }
    const page1 = await listCustomerDanServiceEnquiries({
      organizationPrisma: prisma,
      customerUserId: CUSTOMER_A,
      page: 1,
      limit: 20,
    });
    assert.equal(page1.enquiries.length, 20);
    assert.equal(page1.pagination.hasNextPage, true);
  });
});

describe('getCustomerDanServiceEnquiryById', () => {
  it('rejects cross-customer access', async () => {
    const prisma = buildPrisma([baseRow({ customerUserId: CUSTOMER_A })]);
    await assert.rejects(
      () =>
        getCustomerDanServiceEnquiryById({
          organizationPrisma: prisma,
          customerUserId: CUSTOMER_B,
          enquiryId: ENQUIRY_ID,
        }),
      (error: unknown) => error instanceof DanServicesError && error.statusCode === 404,
    );
  });
});

describe('listStaffDanServiceEnquiries', () => {
  let rows: EnquiryRow[];
  let prisma: ReturnType<typeof buildPrisma>;

  beforeEach(() => {
    rows = [
      baseRow({
        id: '1',
        reference: 'DS-2026-01000',
        fullName: 'Sara',
        phoneE164: '+966500011122',
      }),
      baseRow({
        id: '2',
        reference: 'DS-2026-02000',
        fullName: 'Omar',
        phoneE164: '+966533344455',
        status: 'IN_REVIEW',
      }),
    ];
    prisma = buildPrisma(rows);
  });

  it('filters by status and search reference', async () => {
    const result = await listStaffDanServiceEnquiries({
      organizationPrisma: prisma,
      status: 'IN_REVIEW',
      search: '02000',
    });
    assert.equal(result.enquiries.length, 1);
    assert.equal(result.enquiries[0]?.fullName, 'Omar');
  });

  it('searches phone without spaces', async () => {
    const result = await listStaffDanServiceEnquiries({
      organizationPrisma: prisma,
      search: '9665000',
    });
    assert.equal(result.enquiries.length, 1);
    assert.equal(result.enquiries[0]?.fullName, 'Sara');
  });
});

describe('patchStaffDanServiceEnquiryStatus', () => {
  it('transitions RECEIVED to IN_REVIEW', async () => {
    const rows = [baseRow({ status: 'RECEIVED' })];
    const prisma = buildPrisma(rows);
    const updated = await patchStaffDanServiceEnquiryStatus({
      organizationPrisma: prisma,
      enquiryId: ENQUIRY_ID,
      status: 'IN_REVIEW',
    });
    assert.equal(updated.status, 'IN_REVIEW');
  });

  it('rejects updates when enquiry is CLOSED', async () => {
    const prisma = buildPrisma([baseRow({ status: 'CLOSED' })]);
    await assert.rejects(
      () =>
        patchStaffDanServiceEnquiryStatus({
          organizationPrisma: prisma,
          enquiryId: ENQUIRY_ID,
          status: 'IN_REVIEW',
        }),
      (error: unknown) => error instanceof DanServicesError && error.statusCode === 400,
    );
  });

  it('rejects duplicate IN_REVIEW patch', async () => {
    const prisma = buildPrisma([baseRow({ status: 'IN_REVIEW' })]);
    await assert.rejects(
      () =>
        patchStaffDanServiceEnquiryStatus({
          organizationPrisma: prisma,
          enquiryId: ENQUIRY_ID,
          status: 'IN_REVIEW',
        }),
      (error: unknown) => error instanceof DanServicesError && error.statusCode === 400,
    );
  });
});

describe('getStaffDanServiceEnquiryById', () => {
  it('returns staff detail for tenant row', async () => {
    const prisma = buildPrisma([baseRow({})]);
    const row = await getStaffDanServiceEnquiryById({
      organizationPrisma: prisma,
      enquiryId: ENQUIRY_ID,
    });
    assert.equal(row.reference, 'DS-2026-00042');
    assert.deepEqual(row.drinkProducts, []);
  });
});