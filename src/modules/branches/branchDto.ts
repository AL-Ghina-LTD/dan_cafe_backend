import type { Branch, BranchOpeningHour } from '@prisma/client-organization';

export interface BranchOpeningHourPublic {
  dayOfWeek: number;
  isClosed: boolean;
  openTime: string | null;
  closeTime: string | null;
}

export interface BranchPublic {
  id: string;
  code: string;
  nameEn: string;
  nameAr: string;
  descriptionEn: string | null;
  descriptionAr: string | null;
  phone: string | null;
  email: string | null;
  addressEn: string;
  addressAr: string;
  cityEn: string;
  cityAr: string;
  latitude: number;
  longitude: number;
  timezone: string;
  status: Branch['status'];
  isPickupEnabled: boolean;
  cupRewardsEnabled: boolean;
  sortOrder: number;
  openingHours: BranchOpeningHourPublic[];
}

/** Present on GET /api/branches when customer latitude/longitude query is supplied. */
export type BranchPublicWithDistance = BranchPublic & {
  distanceKm: number | null;
};

function decimalToNumber(value: { toNumber(): number }): number {
  return value.toNumber();
}

export { decimalToNumber };

/** Formats Prisma/pg TIME as HH:mm:ss (UTC clock fields on 1970-01-01 Date). */
export function formatBranchLocalTime(value: Date | null): string | null {
  if (!value) {
    return null;
  }
  const h = value.getUTCHours().toString().padStart(2, '0');
  const m = value.getUTCMinutes().toString().padStart(2, '0');
  const s = value.getUTCSeconds().toString().padStart(2, '0');
  return `${h}:${m}:${s}`;
}

export function toOpeningHourPublic(row: BranchOpeningHour): BranchOpeningHourPublic {
  return {
    dayOfWeek: row.dayOfWeek,
    isClosed: row.isClosed,
    openTime: row.isClosed ? null : formatBranchLocalTime(row.openTime),
    closeTime: row.isClosed ? null : formatBranchLocalTime(row.closeTime),
  };
}

export function toBranchPublic(
  branch: Branch & { openingHours: BranchOpeningHour[] },
): BranchPublic {
  const hours = [...branch.openingHours].sort((a, b) => a.dayOfWeek - b.dayOfWeek);
  return {
    id: branch.id,
    code: branch.code,
    nameEn: branch.nameEn,
    nameAr: branch.nameAr,
    descriptionEn: branch.descriptionEn,
    descriptionAr: branch.descriptionAr,
    phone: branch.phone,
    email: branch.email,
    addressEn: branch.addressEn,
    addressAr: branch.addressAr,
    cityEn: branch.cityEn,
    cityAr: branch.cityAr,
    latitude: decimalToNumber(branch.latitude),
    longitude: decimalToNumber(branch.longitude),
    timezone: branch.timezone,
    status: branch.status,
    isPickupEnabled: branch.isPickupEnabled,
    cupRewardsEnabled: branch.cupRewardsEnabled ?? false,
    sortOrder: branch.sortOrder,
    openingHours: hours.map(toOpeningHourPublic),
  };
}
