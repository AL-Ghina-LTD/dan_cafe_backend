import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';
import { DateTime } from 'luxon';

import {
  createDanServiceEnquiry,
  type CreateDanServiceEnquiryInput,
} from './createEnquiry.service';
import { DanServicesError } from './errors';

const CUSTOMER_ID = '11111111-1111-4111-8111-111111111111';
const DRINK_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

type MockState = {
  enquiries: Array<Record<string, unknown>>;
  idempotency: Array<Record<string, unknown>>;
  refSeq: number;
};

function futureStartsAt(): string {
  return DateTime.now()
    .setZone('Asia/Riyadh')
    .plus({ days: 2, hours: 2 })
    .toISO()!;
}

function baseSupply(): CreateDanServiceEnquiryInput {
  return {
    type: 'SUPPLY',
    fullName: 'Lina Al Harbi',
    phone: '0512345678',
    city: 'Riyadh',
    businessName: 'North Cafe',
    productsAndQuantities: 'Brazil 10 kg',
  };
}

function buildMockPrisma(state: MockState) {
  const tx = {
    danServiceEnquiry: {
      findFirst: async () => {
        const year = DateTime.now().setZone('Asia/Riyadh').year;
        const prefix = `DS-${year}-`;
        const refs = state.enquiries
          .map((e) => String(e.reference ?? ''))
          .filter((r) => r.startsWith(prefix))
          .sort();
        return refs.length ? { reference: refs[refs.length - 1] } : null;
      },
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const year = DateTime.now().setZone('Asia/Riyadh').year;
        state.refSeq += 1;
        const reference = `DS-${year}-${String(state.refSeq).padStart(5, '0')}`;
        const row = {
          id: `enq-${state.refSeq}`,
          reference,
          type: data.type,
          status: 'RECEIVED',
          illustrative: true,
          isQuote: false,
          isBooking: false,
          submittedAt: new Date(),
        };
        state.enquiries.push(row);
        return row;
      },
    },
    danServiceEnquiryIdempotencyKey: {
      create: async (args: {
        data: {
          customerUserId: string;
          idempotencyKey: string;
          requestFingerprint: string;
          enquiryId: string;
        };
      }) => {
        const enquiry = state.enquiries.find((e) => e.id === args.data.enquiryId);
        state.idempotency.push({ ...args.data, enquiry });
        return args.data;
      },
    },
  };

  const catalogRow = { isActive: true };

  return {
    danServiceCrop: {
      count: async () => 1,
      findUnique: async () => null,
    },
    danServiceCorner: {
      findUnique: async () => ({
        id: 'espresso',
        isActive: true,
        nameEn: 'Espresso',
        price: { toString: () => '1200' },
      }),
    },
    danServiceCornerChoice: {
      findUnique: async () => ({ id: 'espresso', ...catalogRow }),
    },
    danServicePackage: {
      findUnique: async () => null,
    },
    product: {
      findMany: async ({ where }: { where: { id: { in: string[] } } }) =>
        where.id.in.map((id) => ({
          id,
          nameEn: 'Latte',
          nameAr: 'لاتيه',
          category: {
            code: 'coffee',
            nameEn: 'Coffee',
            nameAr: 'قهوة',
            isActive: true,
          },
        })),
    },
    danServiceEnquiryIdempotencyKey: {
      findUnique: async ({
        where,
      }: {
        where: {
          customerUserId_idempotencyKey: {
            customerUserId: string;
            idempotencyKey: string;
          };
        };
      }) => {
        const row = state.idempotency.find(
          (item) =>
            item.customerUserId ===
              where.customerUserId_idempotencyKey.customerUserId &&
            item.idempotencyKey ===
              where.customerUserId_idempotencyKey.idempotencyKey,
        );
        if (!row) return null;
        return { ...row, enquiry: row.enquiry };
      },
    },
    danServiceEnquiry: tx.danServiceEnquiry,
    $transaction: async (fn: (inner: typeof tx) => Promise<unknown>) => fn(tx),
  } as unknown as OrganizationPrismaClient;
}

describe('createDanServiceEnquiry', () => {
  let state: MockState;

  beforeEach(() => {
    state = { enquiries: [], idempotency: [], refSeq: 0 };
  });

  const run = (body: CreateDanServiceEnquiryInput, idempotencyKey?: string) =>
    createDanServiceEnquiry({
      organizationPrisma: buildMockPrisma(state),
      organizationSlug: 'dan-cafe',
      customerUserId: CUSTOMER_ID,
      body,
      idempotencyKey,
    });

  it('creates SUPPLY enquiry with DS reference', async () => {
    const data = await run(baseSupply());
    assert.match(data.reference, /^DS-\d{4}-\d{5}$/);
    assert.equal(data.type, 'SUPPLY');
  });

  const typeBodies: Array<[CreateDanServiceEnquiryInput['type'], CreateDanServiceEnquiryInput]> = [
    [
      'COLLABORATION',
      { ...baseSupply(), type: 'COLLABORATION', ideaAndGoals: 'Co-brand' },
    ],
    [
      'FRANCHISE',
      {
        ...baseSupply(),
        type: 'FRANCHISE',
        franchiseTypeAndLocation: 'Eastern Province',
      },
    ],
    [
      'CAREERS',
      {
        ...baseSupply(),
        type: 'CAREERS',
        email: 'lina@example.com',
        preferredRole: 'Barista',
        experience: '2 years',
      },
    ],
    [
      'CROP_SUPPLY',
      {
        ...baseSupply(),
        type: 'CROP_SUPPLY',
        quantityKg: 5,
        brewingMethod: 'Filter',
      },
    ],
    [
      'CORNER',
      {
        ...baseSupply(),
        type: 'CORNER',
        occasion: 'Launch',
        venue: 'Boulevard',
        startsAt: futureStartsAt(),
        cupCount: 80,
        drinkProductIds: [DRINK_ID],
        cornerId: 'espresso',
      },
    ],
    [
      'PACKAGE',
      {
        ...baseSupply(),
        type: 'PACKAGE',
        occasion: 'Gathering',
        venue: 'Villa',
        startsAt: futureStartsAt(),
        cupCount: 40,
        drinkProductIds: [DRINK_ID],
        cornerId: 'espresso',
      },
    ],
    [
      'SMALL_ORDER',
      {
        ...baseSupply(),
        type: 'SMALL_ORDER',
        occasion: 'Office',
        venue: 'HQ',
        startsAt: futureStartsAt(),
        cupCount: 12,
        drinkProductIds: [DRINK_ID],
      },
    ],
  ];

  for (const [type, body] of typeBodies) {
    it(`creates ${type} enquiry`, async () => {
      const data = await run(body);
      assert.equal(data.type, type);
    });
  }

  it('rejects CAREERS without email', async () => {
    await assert.rejects(
      () =>
        run({
          ...baseSupply(),
          type: 'CAREERS',
          preferredRole: 'Ops',
          experience: '5y',
        }),
      (error: unknown) => error instanceof DanServicesError,
    );
  });

  it('rejects demo drink ids', async () => {
    await assert.rejects(
      () =>
        run({
          ...baseSupply(),
          type: 'SMALL_ORDER',
          occasion: 'Office',
          venue: 'HQ',
          startsAt: futureStartsAt(),
          cupCount: 10,
          drinkProductIds: ['demo-latte'],
        }),
      (error: unknown) => error instanceof DanServicesError,
    );
  });

  it('reuses idempotency key for identical body', async () => {
    const body = baseSupply();
    const first = await run(body, 'idem-a');
    const second = await run(body, 'idem-a');
    assert.equal(first.reference, second.reference);
    assert.equal(state.enquiries.length, 1);
  });

  it('rejects idempotency fingerprint mismatch', async () => {
    await run(baseSupply(), 'idem-b');
    await assert.rejects(
      () => run({ ...baseSupply(), city: 'Jeddah' }, 'idem-b'),
      (error: unknown) =>
        error instanceof DanServicesError && error.statusCode === 409,
    );
  });

});