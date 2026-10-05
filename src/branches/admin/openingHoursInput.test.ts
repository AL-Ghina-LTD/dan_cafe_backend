import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { BranchError } from '../errors';
import { parseOpeningHoursInput } from './openingHoursInput';

describe('parseOpeningHoursInput', () => {
  it('accepts valid same-day hours', () => {
    const rows = parseOpeningHoursInput([
      { dayOfWeek: 0, isClosed: false, openTime: '08:00', closeTime: '22:00:00' },
    ]);
    assert.equal(rows.length, 1);
    assert.equal(rows[0]?.isClosed, false);
  });

  it('rejects duplicate dayOfWeek', () => {
    assert.throws(
      () =>
        parseOpeningHoursInput([
          { dayOfWeek: 1, isClosed: true },
          { dayOfWeek: 1, isClosed: false, openTime: '08:00', closeTime: '09:00' },
        ]),
      (error: unknown) =>
        error instanceof BranchError && error.code === 'BRANCH_INVALID_OPENING_HOURS',
    );
  });

  it('rejects overnight hours', () => {
    assert.throws(
      () =>
        parseOpeningHoursInput([
          { dayOfWeek: 2, isClosed: false, openTime: '22:00', closeTime: '08:00' },
        ]),
      (error: unknown) =>
        error instanceof BranchError && error.code === 'BRANCH_INVALID_OPENING_HOURS',
    );
  });

  it('rejects invalid time format', () => {
    assert.throws(
      () =>
        parseOpeningHoursInput([
          { dayOfWeek: 3, isClosed: false, openTime: '25:00', closeTime: '26:00' },
        ]),
      (error: unknown) => error instanceof BranchError,
    );
  });
});
