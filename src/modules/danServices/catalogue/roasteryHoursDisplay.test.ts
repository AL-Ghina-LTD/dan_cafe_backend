import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { DEFAULT_ROASTERY_HOURS } from './defaultCatalogueSeed';
import { formatRoasteryHoursDisplay } from './roasteryHoursDisplay';

describe('formatRoasteryHoursDisplay', () => {
  it('groups Sun–Thu and formats default seed hours', () => {
    const { hoursDisplayEn, hoursDisplayAr } = formatRoasteryHoursDisplay(DEFAULT_ROASTERY_HOURS);
    assert.deepEqual(hoursDisplayEn, [
      'Sunday–Thursday 9 am–5 pm',
      'Friday closed',
      'Saturday 9 am–2 pm',
    ]);
    assert.equal(hoursDisplayAr[0], 'الأحد–الخميس 9 ص–5 م');
    assert.equal(hoursDisplayAr[1], 'الجمعة: مغلق');
    assert.equal(hoursDisplayAr[2], 'السبت 9 ص–2 م');
  });

  it('formats a single closed weekday', () => {
    const { hoursDisplayEn } = formatRoasteryHoursDisplay([
      { day: 'WEDNESDAY', closed: true, open: null, close: null, sortOrder: 0 },
    ]);
    assert.deepEqual(hoursDisplayEn, ['Wednesday closed']);
  });

  it('groups consecutive days with identical open hours', () => {
    const rows = (
      [
        ['MONDAY', 0],
        ['TUESDAY', 1],
        ['WEDNESDAY', 2],
      ] as const
    ).map(([day, sortOrder]) => ({
      day,
      closed: false as const,
      open: '10:00',
      close: '18:00',
      sortOrder,
    }));
    const { hoursDisplayEn } = formatRoasteryHoursDisplay(rows);
    assert.deepEqual(hoursDisplayEn, ['Monday–Wednesday 10 am–6 pm']);
  });

  it('splits groups when hours change', () => {
    const { hoursDisplayEn } = formatRoasteryHoursDisplay([
      { day: 'SUNDAY', closed: false, open: '09:00', close: '12:00', sortOrder: 0 },
      { day: 'MONDAY', closed: false, open: '13:00', close: '17:00', sortOrder: 1 },
    ]);
    assert.deepEqual(hoursDisplayEn, [
      'Sunday 9 am–12 pm',
      'Monday 1 pm–5 pm',
    ]);
  });

  it('orders by week starting Sunday regardless of input order', () => {
    const { hoursDisplayEn } = formatRoasteryHoursDisplay([
      { day: 'SATURDAY', closed: false, open: '09:00', close: '14:00', sortOrder: 6 },
      { day: 'SUNDAY', closed: false, open: '09:00', close: '17:00', sortOrder: 0 },
    ]);
    assert.deepEqual(hoursDisplayEn, [
      'Sunday 9 am–5 pm',
      'Saturday 9 am–2 pm',
    ]);
  });
});