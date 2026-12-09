import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { DanServiceRoastery, DanServiceRoasteryHour } from '@prisma/client-organization';
import { Prisma } from '@prisma/client-organization';

import { DEFAULT_ROASTERY, DEFAULT_ROASTERY_HOURS } from './defaultCatalogueSeed';
import { toAdminRoasteryDto, toCustomerRoasteryDto } from './catalogueDto';

function roasteryRow(): DanServiceRoastery {
  return {
    id: 'roastery',
    titleEn: DEFAULT_ROASTERY.titleEn,
    titleAr: DEFAULT_ROASTERY.titleAr,
    headlineEn: DEFAULT_ROASTERY.headlineEn,
    headlineAr: DEFAULT_ROASTERY.headlineAr,
    sublineEn: DEFAULT_ROASTERY.sublineEn,
    sublineAr: DEFAULT_ROASTERY.sublineAr,
    googleListingNameEn: DEFAULT_ROASTERY.googleListingNameEn,
    googleListingNameAr: DEFAULT_ROASTERY.googleListingNameAr,
    addressEn: DEFAULT_ROASTERY.addressEn,
    addressAr: DEFAULT_ROASTERY.addressAr,
    phoneE164: DEFAULT_ROASTERY.phoneE164,
    phoneDisplay: DEFAULT_ROASTERY.phoneDisplay,
    latitude: new Prisma.Decimal(DEFAULT_ROASTERY.latitude),
    longitude: new Prisma.Decimal(DEFAULT_ROASTERY.longitude),
    mapsUrl: DEFAULT_ROASTERY.mapsUrl,
    timezone: DEFAULT_ROASTERY.timezone,
    sourceCheckedOn: DEFAULT_ROASTERY.sourceCheckedOn,
    sourceNoteEn: DEFAULT_ROASTERY.sourceNoteEn,
    sourceNoteAr: DEFAULT_ROASTERY.sourceNoteAr,
    noticeEn: DEFAULT_ROASTERY.noticeEn,
    noticeAr: DEFAULT_ROASTERY.noticeAr,
    isActive: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

function hourRows(): DanServiceRoasteryHour[] {
  return DEFAULT_ROASTERY_HOURS.map((h) => ({
    id: `hour-${h.day}`,
    roasteryId: 'roastery',
    day: h.day,
    closed: h.closed,
    open: h.open,
    close: h.close,
    sortOrder: h.sortOrder,
    createdAt: new Date(),
    updatedAt: new Date(),
  }));
}

describe('toCustomerRoasteryDto', () => {
  it('exposes OpenAPI hoursDisplayEn and hoursDisplayAr from structured hours', () => {
    const dto = toCustomerRoasteryDto(roasteryRow(), hourRows());
    assert.ok(Array.isArray(dto.hoursDisplayEn));
    assert.ok(Array.isArray(dto.hoursDisplayAr));
    assert.equal('hoursDisplay' in dto, false);
    assert.equal('hoursDisplayLines' in dto, false);
    assert.deepEqual(dto.hoursDisplayEn, [
      'Sunday–Thursday 9 am–5 pm',
      'Friday closed',
      'Saturday 9 am–2 pm',
    ]);
    assert.equal(dto.timezone, 'Asia/Riyadh');
    assert.equal(dto.titleEn, DEFAULT_ROASTERY.titleEn);
    assert.equal(dto.noticeEn, DEFAULT_ROASTERY.noticeEn);
    assert.equal(dto.googleListingName, DEFAULT_ROASTERY.googleListingNameEn);
    assert.equal(dto.googleListingNameEn, DEFAULT_ROASTERY.googleListingNameEn);
    assert.equal(dto.googleListingNameAr, DEFAULT_ROASTERY.googleListingNameAr);
  });
});

describe('toAdminRoasteryDto', () => {
  it('includes legacy hoursDisplayLines for ERP while customer display is computed', () => {
    const admin = toAdminRoasteryDto(roasteryRow(), hourRows(), [
      {
        id: 'line-1',
        roasteryId: 'roastery',
        textEn: 'Manual line',
        textAr: 'سطر يدوي',
        sortOrder: 0,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ]);
    assert.equal(admin.isActive, true);
    assert.equal(admin.hoursDisplayLines?.[0]?.textEn, 'Manual line');
    assert.deepEqual(admin.hoursDisplayEn, [
      'Sunday–Thursday 9 am–5 pm',
      'Friday closed',
      'Saturday 9 am–2 pm',
    ]);
  });
});