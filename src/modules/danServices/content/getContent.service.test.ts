import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  getDanServicesCornerById,
  getDanServicesHub,
  getDanServicesRoastery,
  listDanServicesCorners,
} from './getContent.service';

describe('danServices content', () => {
  it('returns hub with four sections', () => {
    const hub = getDanServicesHub();
    assert.equal(hub.sections.length, 4);
    assert.equal(hub.title, 'Dan Services');
  });

  it('roastery is never a pickup branch', () => {
    assert.equal(getDanServicesRoastery().isPickupBranch, false);
  });

  it('lists seeded corners and detail', () => {
    const list = listDanServicesCorners(1, 20);
    assert.equal(list.corners.length, 3);
    assert.equal(getDanServicesCornerById('espresso').price, '1200.00');
  });
});
