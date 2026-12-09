import type { DanServiceRoasteryHour } from '@prisma/client-organization';

const WEEKDAY_ORDER = [
  'SUNDAY',
  'MONDAY',
  'TUESDAY',
  'WEDNESDAY',
  'THURSDAY',
  'FRIDAY',
  'SATURDAY',
] as const;

type Weekday = (typeof WEEKDAY_ORDER)[number];

const DAY_LABEL_EN: Record<Weekday, string> = {
  SUNDAY: 'Sunday',
  MONDAY: 'Monday',
  TUESDAY: 'Tuesday',
  WEDNESDAY: 'Wednesday',
  THURSDAY: 'Thursday',
  FRIDAY: 'Friday',
  SATURDAY: 'Saturday',
};

const DAY_LABEL_AR: Record<Weekday, string> = {
  SUNDAY: 'الأحد',
  MONDAY: 'الإثنين',
  TUESDAY: 'الثلاثاء',
  WEDNESDAY: 'الأربعاء',
  THURSDAY: 'الخميس',
  FRIDAY: 'الجمعة',
  SATURDAY: 'السبت',
};

export type RoasteryHourScheduleInput = Pick<
  DanServiceRoasteryHour,
  'day' | 'closed' | 'open' | 'close' | 'sortOrder'
>;

type NormalizedHour = {
  day: Weekday;
  closed: boolean;
  open: string | null;
  close: string | null;
};

type HourGroup =
  | { kind: 'closed'; start: Weekday; end: Weekday }
  | { kind: 'open'; start: Weekday; end: Weekday; open: string; close: string };

function normalizeHours(hours: RoasteryHourScheduleInput[]): NormalizedHour[] {
  const byDay = new Map<string, RoasteryHourScheduleInput>();
  for (const row of hours) {
    byDay.set(row.day, row);
  }
  const ordered: NormalizedHour[] = [];
  for (const day of WEEKDAY_ORDER) {
    const row = byDay.get(day);
    if (!row) continue;
    ordered.push({
      day,
      closed: row.closed,
      open: row.closed ? null : row.open,
      close: row.closed ? null : row.close,
    });
  }
  return ordered;
}

function scheduleKey(row: NormalizedHour): string {
  if (row.closed) return 'CLOSED';
  const open = row.open?.trim() ?? '';
  const close = row.close?.trim() ?? '';
  if (!open || !close) return 'CLOSED';
  return `OPEN:${open}|${close}`;
}

function groupHours(normalized: NormalizedHour[]): HourGroup[] {
  if (normalized.length === 0) return [];
  const groups: HourGroup[] = [];
  let currentKey = scheduleKey(normalized[0]!);
  let start = normalized[0]!.day;
  let end = normalized[0]!.day;
  let open = normalized[0]!.open;
  let close = normalized[0]!.close;

  const flush = () => {
    if (currentKey === 'CLOSED') {
      groups.push({ kind: 'closed', start, end });
    } else {
      groups.push({
        kind: 'open',
        start,
        end,
        open: open!.trim(),
        close: close!.trim(),
      });
    }
  };

  for (let i = 1; i < normalized.length; i++) {
    const row = normalized[i]!;
    const key = scheduleKey(row);
    if (key === currentKey) {
      end = row.day;
      continue;
    }
    flush();
    currentKey = key;
    start = row.day;
    end = row.day;
    open = row.open;
    close = row.close;
  }
  flush();
  return groups;
}

function formatTimeEn(hhmm: string): string {
  const [hRaw, mRaw] = hhmm.split(':');
  const h = Number(hRaw);
  const m = Number(mRaw);
  const period = h >= 12 ? 'pm' : 'am';
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  if (m === 0) return `${hour12} ${period}`;
  return `${hour12}:${String(m).padStart(2, '0')} ${period}`;
}

function formatTimeAr(hhmm: string): string {
  const [hRaw, mRaw] = hhmm.split(':');
  const h = Number(hRaw);
  const m = Number(mRaw);
  const period = h >= 12 ? 'م' : 'ص';
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  if (m === 0) return `${hour12} ${period}`;
  return `${hour12}:${String(m).padStart(2, '0')} ${period}`;
}

function formatDayRangeEn(start: Weekday, end: Weekday): string {
  if (start === end) return DAY_LABEL_EN[start];
  return `${DAY_LABEL_EN[start]}–${DAY_LABEL_EN[end]}`;
}

function formatDayRangeAr(start: Weekday, end: Weekday): string {
  if (start === end) return DAY_LABEL_AR[start];
  return `${DAY_LABEL_AR[start]}–${DAY_LABEL_AR[end]}`;
}

function formatGroupEn(group: HourGroup): string {
  if (group.kind === 'closed') {
    const label = formatDayRangeEn(group.start, group.end);
    return group.start === group.end ? `${label} closed` : `${label}: closed`;
  }
  const days = formatDayRangeEn(group.start, group.end);
  return `${days} ${formatTimeEn(group.open)}–${formatTimeEn(group.close)}`;
}

function formatGroupAr(group: HourGroup): string {
  if (group.kind === 'closed') {
    const label = formatDayRangeAr(group.start, group.end);
    return `${label}: مغلق`;
  }
  const days = formatDayRangeAr(group.start, group.end);
  return `${days} ${formatTimeAr(group.open)}–${formatTimeAr(group.close)}`;
}

/**
 * Build customer-facing hours display lines from structured weekly rows.
 * Times are roastery wall-clock (stored as HH:mm); timezone is metadata on the roastery payload.
 */
export function formatRoasteryHoursDisplay(hours: RoasteryHourScheduleInput[]): {
  hoursDisplayEn: string[];
  hoursDisplayAr: string[];
} {
  const groups = groupHours(normalizeHours(hours));
  return {
    hoursDisplayEn: groups.map(formatGroupEn),
    hoursDisplayAr: groups.map(formatGroupAr),
  };
}