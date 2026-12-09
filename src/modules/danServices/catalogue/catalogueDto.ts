import type {
  DanServiceCorner,
  DanServiceCornerChoice,
  DanServiceCrop,
  DanServicePackage,
  DanServiceRoastery,
  DanServiceRoasteryHour,
  DanServiceRoasteryHoursDisplayLine,
  DanServiceCropsPage,
} from '@prisma/client-organization';

import { formatRoasteryHoursDisplay } from './roasteryHoursDisplay';

function money(value: { toString(): string } | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  return value.toString();
}

export function toCustomerCropDto(row: DanServiceCrop) {
  return {
    id: row.id,
    nameEn: row.nameEn,
    nameAr: row.nameAr,
    processEn: row.processEn,
    processAr: row.processAr,
    roastEn: row.roastEn,
    roastAr: row.roastAr,
    notesEn: row.notesEn,
    notesAr: row.notesAr,
    brewEn: row.brewEn,
    brewAr: row.brewAr,
    form: row.form,
    packWeightKg: Number(row.packWeightKg),
    price: money(row.price)!,
    currencyCode: row.currencyCode,
    illustrative: row.illustrative,
    priceLineEn: row.priceLineEn,
    priceLineAr: row.priceLineAr,
    packLineEn: row.packLineEn,
    packLineAr: row.packLineAr,
    disclaimerEn: row.disclaimerEn,
    disclaimerAr: row.disclaimerAr,
  };
}

export function toCustomerCornerDto(row: DanServiceCorner) {
  return {
    id: row.id,
    nameEn: row.nameEn,
    nameAr: row.nameAr,
    size: row.sizeEn,
    sizeEn: row.sizeEn,
    sizeAr: row.sizeAr,
    setupEn: row.setupEn,
    setupAr: row.setupAr,
    detailEn: row.detailEn,
    detailAr: row.detailAr,
    baristas: row.baristas,
    price: money(row.price)!,
    currencyCode: row.currencyCode,
    illustrative: row.illustrative,
    noticeEn: row.noticeEn,
    noticeAr: row.noticeAr,
    conceptNoticeEn: row.conceptNoticeEn,
    conceptNoticeAr: row.conceptNoticeAr,
  };
}

export function toCustomerCornerChoiceDto(row: DanServiceCornerChoice) {
  return {
    id: row.id,
    nameEn: row.nameEn,
    nameAr: row.nameAr,
    priced: row.priced,
    price: money(row.price),
    currencyCode: row.currencyCode,
  };
}

export function toCustomerPackageDto(row: DanServicePackage) {
  return {
    id: row.id,
    nameEn: row.nameEn,
    nameAr: row.nameAr,
    cups: row.cups,
    hours: row.hours,
    baristas: row.baristas,
    cornerId: row.cornerId,
    price: money(row.price)!,
    currencyCode: row.currencyCode,
    illustrative: row.illustrative,
    noticeEn: row.noticeEn,
    noticeAr: row.noticeAr,
    conceptNoticeEn: row.conceptNoticeEn,
    conceptNoticeAr: row.conceptNoticeAr,
  };
}

export function toCustomerRoasteryDto(row: DanServiceRoastery, hours: DanServiceRoasteryHour[]) {
  const { hoursDisplayEn, hoursDisplayAr } = formatRoasteryHoursDisplay(hours);
  return {
    id: row.id,
    titleEn: row.titleEn,
    titleAr: row.titleAr,
    headlineEn: row.headlineEn,
    headlineAr: row.headlineAr,
    sublineEn: row.sublineEn,
    sublineAr: row.sublineAr,
    isPickupBranch: false as const,
    googleListingName: row.googleListingNameEn,
    googleListingNameEn: row.googleListingNameEn,
    googleListingNameAr: row.googleListingNameAr,
    addressEn: row.addressEn,
    addressAr: row.addressAr,
    phoneE164: row.phoneE164,
    phoneDisplay: row.phoneDisplay,
    latitude: Number(row.latitude),
    longitude: Number(row.longitude),
    mapsUrl: row.mapsUrl,
    timezone: row.timezone,
    sourceCheckedOn: row.sourceCheckedOn,
    sourceNote: row.sourceNoteEn,
    sourceNoteEn: row.sourceNoteEn,
    sourceNoteAr: row.sourceNoteAr,
    noticeEn: row.noticeEn,
    noticeAr: row.noticeAr,
    hours: hours.map((h) => ({
      day: h.day,
      closed: h.closed,
      open: h.open,
      close: h.close,
    })),
    hoursDisplayEn,
    hoursDisplayAr,
  };
}

/** Staff GET: customer roastery payload + admin metadata (legacy DB display lines for ERP). */
export function toAdminRoasteryDto(
  row: DanServiceRoastery,
  hours: DanServiceRoasteryHour[],
  hoursDisplayLines: DanServiceRoasteryHoursDisplayLine[],
) {
  return {
    ...toCustomerRoasteryDto(row, hours),
    isActive: row.isActive,
    hoursDisplayLines: hoursDisplayLines.map((line) => ({
      textEn: line.textEn,
      textAr: line.textAr,
      sortOrder: line.sortOrder,
    })),
  };
}

export function toCropsPageDto(row: DanServiceCropsPage) {
  return {
    titleEn: row.titleEn,
    titleAr: row.titleAr,
    headlineEn: row.headlineEn,
    headlineAr: row.headlineAr,
  };
}

export type CatalogueSampleRow = {
  id: string;
  nameEn: string;
  nameAr: string;
  price: string;
};