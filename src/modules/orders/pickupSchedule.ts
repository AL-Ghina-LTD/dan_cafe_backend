import { DateTime } from 'luxon';

import type { BranchOpeningHour } from '@prisma/client-organization';

import { OrderError } from './errors';

const MIN_LEAD_MINUTES = 15;
const MAX_HORIZON_DAYS = 7;
const MINUTE_INCREMENT = 5;

function toBranchDayOfWeek(local: DateTime): number {
  return local.weekday === 7 ? 0 : local.weekday;
}

function minutesFromDbTime(value: Date): number {
  return value.getUTCHours() * 60 + value.getUTCMinutes();
}

export function validatePickupAt(input: {
  pickupAtIso: string;
  branchTimezone: string;
  openingHours: BranchOpeningHour[];
  now?: Date;
}): Date {
  const pickupUtc = DateTime.fromISO(input.pickupAtIso, { zone: 'utc' });
  if (!pickupUtc.isValid) {
    throw new OrderError('ORDER_INVALID_PICKUP_TIME', 400, 'pickupAt must be a valid ISO-8601 UTC timestamp');
  }

  if (pickupUtc.second !== 0 || pickupUtc.millisecond !== 0) {
    throw new OrderError(
      'ORDER_INVALID_PICKUP_TIME',
      400,
      'pickupAt must use zero seconds and milliseconds',
    );
  }

  if (pickupUtc.minute % MINUTE_INCREMENT !== 0) {
    throw new OrderError(
      'ORDER_INVALID_PICKUP_TIME',
      400,
      `pickupAt must align to ${MINUTE_INCREMENT}-minute increments`,
    );
  }

  const now = input.now ?? new Date();
  const nowUtc = DateTime.fromJSDate(now, { zone: 'utc' });
  const minPickup = nowUtc.plus({ minutes: MIN_LEAD_MINUTES });
  if (pickupUtc < minPickup) {
    throw new OrderError(
      'ORDER_INVALID_PICKUP_TIME',
      400,
      `pickupAt must be at least ${MIN_LEAD_MINUTES} minutes from now`,
    );
  }

  const maxPickup = nowUtc.plus({ days: MAX_HORIZON_DAYS });
  if (pickupUtc > maxPickup) {
    throw new OrderError(
      'ORDER_INVALID_PICKUP_TIME',
      400,
      `pickupAt must be within ${MAX_HORIZON_DAYS} days`,
    );
  }

  const pickupLocal = pickupUtc.setZone(input.branchTimezone);
  if (!pickupLocal.isValid) {
    throw new OrderError('ORDER_INVALID_PICKUP_TIME', 400, 'Branch timezone is invalid');
  }

  const dayOfWeek = toBranchDayOfWeek(pickupLocal);
  const hoursRow = input.openingHours.find((row) => row.dayOfWeek === dayOfWeek);
  if (!hoursRow || hoursRow.isClosed || !hoursRow.openTime || !hoursRow.closeTime) {
    throw new OrderError('ORDER_BRANCH_CLOSED', 400, 'Branch is closed at the selected pickup time');
  }

  const pickupMinutes = pickupLocal.hour * 60 + pickupLocal.minute;
  const openMinutes = minutesFromDbTime(hoursRow.openTime);
  const closeMinutes = minutesFromDbTime(hoursRow.closeTime);

  if (pickupMinutes < openMinutes || pickupMinutes >= closeMinutes) {
    throw new OrderError(
      'ORDER_INVALID_PICKUP_TIME',
      400,
      'pickupAt must fall within branch opening hours and before closing',
    );
  }

  return pickupUtc.toJSDate();
}
