import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { getDanServicesBusiness, getDanServicesHub, getDanServicesHospitality } from './getContent.service';

describe('danServices static content', () => {
  it('returns hub with four bilingual sections', () => {
    const hub = getDanServicesHub();
    assert.equal(hub.sections.length, 4);
    assert.equal(hub.titleEn, 'Dan Services');
    assert.ok(hub.titleAr.length > 0);
  });

  it('returns business with three enquiry types', () => {
    assert.equal(getDanServicesBusiness().enquiries.length, 3);
  });

  it('hospitality hub has three tiles', () => {
    assert.equal(getDanServicesHospitality().tiles.length, 3);
  });
});