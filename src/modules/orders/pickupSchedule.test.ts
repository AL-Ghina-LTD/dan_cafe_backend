import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { BranchOpeningHour } from '@prisma/client-organization';
import { DateTime } from 'luxon';

import { OrderError } from './errors';
import { validatePickupAt } from './pickupSchedule';

const TZ = 'Asia/Riyadh';

function openHours(dayOfWeek: number): BranchOpeningHour[] {
  return [
    {
      id: 'hour-1',
      branchId: 'branch-1',
      dayOfWeek,
      isClosed: false,
      openTime: new Date(Date.UTC(1970, 0, 1, 9, 0, 0)),
      closeTime: new Date(Date.UTC(1970, 0, 1, 22, 0, 0)),
      createdAt: new Date(),
      updatedAt: new Date(),
    },
  ];
}

describe('validatePickupAt', () => {
  it('accepts pickup within hours with 5-minute increment and 15-minute lead', () => {
    const now = DateTime.fromISO('2026-10-14T06:00:00.000Z', { zone: 'utc' });
    const pickupLocal = now.setZone(TZ).plus({ hours: 2 }).set({ minute: 30, second: 0, millisecond: 0 });
    const pickupUtc = pickupLocal.toUTC().toISO()!;

    const dayOfWeek = pickupLocal.weekday === 7 ? 0 : pickupLocal.weekday;
    const result = validatePickupAt({
      pickupAtIso: pickupUtc,
      branchTimezone: TZ,
      openingHours: openHours(dayOfWeek),
      now: now.toJSDate(),
    });

    assert.ok(result instanceof Date);
  });

  it('rejects pickup before minimum lead time', () => {
    const now = DateTime.fromISO('2026-10-14T10:00:00.000Z', { zone: 'utc' });
    const pickupUtc = now.plus({ minutes: 10 }).toISO()!;

    assert.throws(
      () =>
        validatePickupAt({
          pickupAtIso: pickupUtc,
          branchTimezone: TZ,
          openingHours: openHours(2),
          now: now.toJSDate(),
        }),
      (error: unknown) => error instanceof OrderError && error.code === 'ORDER_INVALID_PICKUP_TIME',
    );
  });

  it('rejects pickup at or after closing', () => {
    const now = DateTime.fromISO('2026-10-14T06:00:00.000Z', { zone: 'utc' });
    const pickupLocal = now.setZone(TZ).set({ hour: 22, minute: 0, second: 0, millisecond: 0 });
    if (pickupLocal <= now.setZone(TZ)) {
      pickupLocal.plus({ days: 1 });
    }
    const dayOfWeek = pickupLocal.weekday === 7 ? 0 : pickupLocal.weekday;

    assert.throws(
      () =>
        validatePickupAt({
          pickupAtIso: pickupLocal.toUTC().toISO()!,
          branchTimezone: TZ,
          openingHours: openHours(dayOfWeek),
          now: now.toJSDate(),
        }),
      (error: unknown) =>
        error instanceof OrderError &&
        (error.code === 'ORDER_INVALID_PICKUP_TIME' || error.code === 'ORDER_BRANCH_CLOSED'),
    );
  });
});
