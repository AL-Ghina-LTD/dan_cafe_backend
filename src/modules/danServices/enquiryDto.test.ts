import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { DanServiceEnquiry } from '@prisma/client-organization';

import { toDanServiceEnquiryCreateData, toDanServiceEnquiryPublic } from './enquiryDto';

function row(partial: Partial<DanServiceEnquiry> & Pick<DanServiceEnquiry, 'type'>): DanServiceEnquiry {
  const now = new Date('2026-12-03T11:31:42.062Z');
  return {
    id: '4486b556-962b-4e63-89c1-8dfcfb201b5a',
    reference: 'DS-2026-00005',
    customerUserId: '40f6c772-7671-4404-bc10-82db5791faf1',
    status: 'IN_REVIEW',
    fullName: 'mudassir soft',
    phoneE164: '+966599143188',
    email: 'mudassirreferal@gmail.com',
    city: 'riyadh',
    businessName: null,
    productsAndQuantities: null,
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
    sampleType: null,
    sampleId: null,
    sampleSnapshot: null,
    illustrative: true,
    isQuote: false,
    isBooking: false,
    submittedAt: now,
    updatedAt: now,
    ...partial,
  };
}

const TYPES = [
  'SUPPLY',
  'COLLABORATION',
  'FRANCHISE',
  'CAREERS',
  'CROP_SUPPLY',
  'CORNER',
  'PACKAGE',
  'SMALL_ORDER',
] as const;

describe('toDanServiceEnquiryPublic', () => {
  it('maps customer and CORNER event fields for staff detail', () => {
    const publicRow = toDanServiceEnquiryPublic(
      row({
        type: 'CORNER',
        occasion: 'married',
        venue: 'riyadh',
        startsAt: new Date('2026-12-03T14:31:00.000Z'),
        cupCount: 20,
        cornerId: 'custom',
        drinkProductIds: ['448ed364-7138-43a6-bef9-5586244d324d'],
        notes: 'Corner notes',
        sampleSnapshot: {
          sampleType: 'CORNER',
          sampleId: 'espresso',
          name: 'Espresso corner',
          price: '1200.00',
          cornerId: 'espresso',
        },
      }),
    );
    assert.equal(publicRow.fullName, 'mudassir soft');
    assert.equal(publicRow.phone, '+966599143188');
    assert.equal(publicRow.occasion, 'married');
    assert.equal(publicRow.startsAt, '2026-12-03T14:31:00.000Z');
    assert.deepEqual(publicRow.drinkProductIds, ['448ed364-7138-43a6-bef9-5586244d324d']);
    assert.equal(publicRow.sample?.name, 'Espresso corner');
  });

  it('does not strip fields per enquiry type', () => {
    for (const type of TYPES) {
      const publicRow = toDanServiceEnquiryPublic(row({ type }));
      assert.equal(publicRow.type, type);
      assert.equal(publicRow.fullName, 'mudassir soft');
      assert.equal(publicRow.reference, 'DS-2026-00005');
    }
  });
});

describe('toDanServiceEnquiryCreateData', () => {
  it('returns summary fields only (not used for staff GET detail)', () => {
    const create = toDanServiceEnquiryCreateData(row({ type: 'CORNER' }));
    assert.equal(create.reference, 'DS-2026-00005');
    assert.equal('fullName' in create, false);
  });
});