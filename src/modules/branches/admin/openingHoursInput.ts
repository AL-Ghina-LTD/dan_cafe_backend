import { BranchError } from '../errors';

export type ParsedOpeningHour = {
  dayOfWeek: number;
  isClosed: boolean;
  openTime: Date | null;
  closeTime: Date | null;
};

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/;

function parseTimeToUtcDate(raw: unknown, fieldLabel: string): Date {
  if (typeof raw !== 'string' || !TIME_RE.test(raw.trim())) {
    throw new BranchError(
      'BRANCH_INVALID_OPENING_HOURS',
      400,
      `${fieldLabel} must be a valid time in HH:mm or HH:mm:ss`,
    );
  }
  const parts = raw.trim().split(':');
  const hours = Number(parts[0]);
  const minutes = Number(parts[1]);
  const seconds = parts[2] ? Number(parts[2]) : 0;
  return new Date(Date.UTC(1970, 0, 1, hours, minutes, seconds));
}

function readBoolean(raw: unknown, fieldLabel: string): boolean {
  if (typeof raw !== 'boolean') {
    throw new BranchError('VALIDATION_ERROR', 400, `${fieldLabel} must be a boolean`);
  }
  return raw;
}

function readDayOfWeek(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isInteger(raw) || raw < 0 || raw > 6) {
    throw new BranchError(
      'VALIDATION_ERROR',
      400,
      'dayOfWeek must be an integer from 0 (Sunday) to 6 (Saturday)',
    );
  }
  return raw;
}

/** Validates API opening-hours payload (one row per day, same-day hours only). */
export function parseOpeningHoursInput(raw: unknown): ParsedOpeningHour[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    throw new BranchError('VALIDATION_ERROR', 400, 'openingHours must be a non-empty array');
  }

  const seenDays = new Set<number>();
  const parsed: ParsedOpeningHour[] = [];

  for (const item of raw) {
    if (typeof item !== 'object' || item === null) {
      throw new BranchError('VALIDATION_ERROR', 400, 'Each opening hour entry must be an object');
    }
    const row = item as Record<string, unknown>;
    const dayOfWeek = readDayOfWeek(row.dayOfWeek);
    if (seenDays.has(dayOfWeek)) {
      throw new BranchError(
        'BRANCH_INVALID_OPENING_HOURS',
        400,
        'Duplicate dayOfWeek in openingHours',
      );
    }
    seenDays.add(dayOfWeek);

    const isClosed = readBoolean(row.isClosed, 'isClosed');
    if (isClosed) {
      parsed.push({ dayOfWeek, isClosed: true, openTime: null, closeTime: null });
      continue;
    }

    const openTime = parseTimeToUtcDate(row.openTime, 'openTime');
    const closeTime = parseTimeToUtcDate(row.closeTime, 'closeTime');
    if (openTime.getTime() >= closeTime.getTime()) {
      throw new BranchError(
        'BRANCH_INVALID_OPENING_HOURS',
        400,
        'openTime must be before closeTime (overnight hours are not supported)',
      );
    }

    parsed.push({ dayOfWeek, isClosed: false, openTime, closeTime });
  }

  return parsed.sort((a, b) => a.dayOfWeek - b.dayOfWeek);
}
