import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { DEFAULT_CROPS, DEFAULT_ROASTERY } from './defaultCatalogueSeed';

describe('danServices catalogue seed defaults', () => {
  it('preserves stable crop ids', () => {
    const ids = DEFAULT_CROPS.map((crop) => crop.id);
    assert.deepEqual(ids, [
      'brazil-cerrado',
      'ethiopia-sidamo',
      'colombia-huila',
      'house-blend',
    ]);
  });

  it('roastery id is stable', () => {
    assert.equal(DEFAULT_ROASTERY.id, 'roastery');
  });
});