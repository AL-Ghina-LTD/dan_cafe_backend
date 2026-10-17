import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { decimalPriceToMinorUnits, minorUnitsToMoneyString } from './money';

describe('orders money', () => {
  it('converts Decimal-style price to minor units without float drift', () => {
    assert.equal(decimalPriceToMinorUnits({ toFixed: () => '18.00' }), 1800);
    assert.equal(decimalPriceToMinorUnits({ toFixed: () => '0.50' }), 50);
    assert.equal(minorUnitsToMoneyString(1800), '18.00');
  });
});
