import { BranchStatus } from '@prisma/client-organization';

import { BranchError } from '../errors';
import { parseOpeningHoursInput, type ParsedOpeningHour } from './openingHoursInput';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function readRequiredString(raw: unknown, field: string, maxLen: number): string {
  if (typeof raw !== 'string') {
    throw new BranchError('VALIDATION_ERROR', 400, `${field} is required`);
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    throw new BranchError('VALIDATION_ERROR', 400, `${field} is required`);
  }
  if (trimmed.length > maxLen) {
    throw new BranchError('VALIDATION_ERROR', 400, `${field} is too long`);
  }
  return trimmed;
}

function readOptionalString(raw: unknown, maxLen: number): string | null {
  if (raw === undefined || raw === null) {
    return null;
  }
  if (typeof raw !== 'string') {
    throw new BranchError('VALIDATION_ERROR', 400, 'Invalid string field');
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return null;
  }
  if (trimmed.length > maxLen) {
    throw new BranchError('VALIDATION_ERROR', 400, 'Field value is too long');
  }
  return trimmed;
}

function readOptionalEmail(raw: unknown): string | null {
  const email = readOptionalString(raw, 255);
  if (email && !EMAIL_RE.test(email)) {
    throw new BranchError('VALIDATION_ERROR', 400, 'email must be a valid email address');
  }
  return email;
}

function readCoordinate(raw: unknown, field: string, min: number, max: number): string {
  let num: number;
  if (typeof raw === 'number') {
    num = raw;
  } else if (typeof raw === 'string' && raw.trim().length > 0) {
    num = Number(raw);
  } else {
    throw new BranchError('VALIDATION_ERROR', 400, `${field} is required`);
  }
  if (!Number.isFinite(num) || num < min || num > max) {
    throw new BranchError('VALIDATION_ERROR', 400, `${field} is out of valid range`);
  }
  return num.toFixed(7);
}

function readBranchStatus(raw: unknown): BranchStatus {
  if (raw !== 'ACTIVE' && raw !== 'INACTIVE') {
    throw new BranchError('VALIDATION_ERROR', 400, 'status must be ACTIVE or INACTIVE');
  }
  return raw;
}

function readBoolean(raw: unknown, field: string, defaultValue: boolean): boolean {
  if (raw === undefined) {
    return defaultValue;
  }
  if (typeof raw !== 'boolean') {
    throw new BranchError('VALIDATION_ERROR', 400, `${field} must be a boolean`);
  }
  return raw;
}

function readSortOrder(raw: unknown): number {
  if (raw === undefined) {
    return 0;
  }
  if (typeof raw !== 'number' || !Number.isInteger(raw)) {
    throw new BranchError('VALIDATION_ERROR', 400, 'sortOrder must be an integer');
  }
  return raw;
}

export type CreateBranchPayload = {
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
  latitude: string;
  longitude: string;
  timezone: string;
  status: BranchStatus;
  isPickupEnabled: boolean;
  sortOrder: number;
  openingHours: ParsedOpeningHour[];
};

export function parseCreateBranchBody(body: unknown): CreateBranchPayload {
  if (typeof body !== 'object' || body === null) {
    throw new BranchError('VALIDATION_ERROR', 400, 'Request body is required');
  }
  const raw = body as Record<string, unknown>;

  return {
    code: readRequiredString(raw.code, 'code', 32),
    nameEn: readRequiredString(raw.nameEn, 'nameEn', 255),
    nameAr: readRequiredString(raw.nameAr, 'nameAr', 255),
    descriptionEn: readOptionalString(raw.descriptionEn, 65535),
    descriptionAr: readOptionalString(raw.descriptionAr, 65535),
    phone: readOptionalString(raw.phone, 32),
    email: readOptionalEmail(raw.email),
    addressEn: readRequiredString(raw.addressEn, 'addressEn', 65535),
    addressAr: readRequiredString(raw.addressAr, 'addressAr', 65535),
    cityEn: readRequiredString(raw.cityEn, 'cityEn', 128),
    cityAr: readRequiredString(raw.cityAr, 'cityAr', 128),
    latitude: readCoordinate(raw.latitude, 'latitude', -90, 90),
    longitude: readCoordinate(raw.longitude, 'longitude', -180, 180),
    timezone: readRequiredString(raw.timezone, 'timezone', 64),
    status: readBranchStatus(raw.status ?? BranchStatus.ACTIVE),
    isPickupEnabled: readBoolean(raw.isPickupEnabled, 'isPickupEnabled', true),
    sortOrder: readSortOrder(raw.sortOrder),
    openingHours: parseOpeningHoursInput(raw.openingHours),
  };
}

export type UpdateBranchPayload = Partial<
  Omit<CreateBranchPayload, 'openingHours' | 'status'>
> & {
  openingHours?: ParsedOpeningHour[];
};

const MANAGER_FORBIDDEN_UPDATE_KEYS = ['code', 'status', 'sortOrder'] as const;

export function parseUpdateBranchBody(
  body: unknown,
  options: { isOrganizationAdmin: boolean },
): UpdateBranchPayload {
  if (typeof body !== 'object' || body === null) {
    throw new BranchError('VALIDATION_ERROR', 400, 'Request body is required');
  }
  const raw = body as Record<string, unknown>;

  if (!options.isOrganizationAdmin) {
    for (const key of MANAGER_FORBIDDEN_UPDATE_KEYS) {
      if (raw[key] !== undefined) {
        throw new BranchError(
          'BRANCH_FORBIDDEN',
          403,
          `Managers cannot change ${key}`,
        );
      }
    }
  }

  const payload: UpdateBranchPayload = {};

  if (raw.code !== undefined) {
    payload.code = readRequiredString(raw.code, 'code', 32);
  }
  if (raw.nameEn !== undefined) {
    payload.nameEn = readRequiredString(raw.nameEn, 'nameEn', 255);
  }
  if (raw.nameAr !== undefined) {
    payload.nameAr = readRequiredString(raw.nameAr, 'nameAr', 255);
  }
  if (raw.descriptionEn !== undefined) {
    payload.descriptionEn = readOptionalString(raw.descriptionEn, 65535);
  }
  if (raw.descriptionAr !== undefined) {
    payload.descriptionAr = readOptionalString(raw.descriptionAr, 65535);
  }
  if (raw.phone !== undefined) {
    payload.phone = readOptionalString(raw.phone, 32);
  }
  if (raw.email !== undefined) {
    payload.email = readOptionalEmail(raw.email);
  }
  if (raw.addressEn !== undefined) {
    payload.addressEn = readRequiredString(raw.addressEn, 'addressEn', 65535);
  }
  if (raw.addressAr !== undefined) {
    payload.addressAr = readRequiredString(raw.addressAr, 'addressAr', 65535);
  }
  if (raw.cityEn !== undefined) {
    payload.cityEn = readRequiredString(raw.cityEn, 'cityEn', 128);
  }
  if (raw.cityAr !== undefined) {
    payload.cityAr = readRequiredString(raw.cityAr, 'cityAr', 128);
  }
  if (raw.latitude !== undefined) {
    payload.latitude = readCoordinate(raw.latitude, 'latitude', -90, 90);
  }
  if (raw.longitude !== undefined) {
    payload.longitude = readCoordinate(raw.longitude, 'longitude', -180, 180);
  }
  if (raw.timezone !== undefined) {
    payload.timezone = readRequiredString(raw.timezone, 'timezone', 64);
  }
  if (raw.isPickupEnabled !== undefined) {
    payload.isPickupEnabled = readBoolean(raw.isPickupEnabled, 'isPickupEnabled', true);
  }
  if (options.isOrganizationAdmin && raw.sortOrder !== undefined) {
    payload.sortOrder = readSortOrder(raw.sortOrder);
  }
  if (raw.openingHours !== undefined) {
    payload.openingHours = parseOpeningHoursInput(raw.openingHours);
  }

  if (Object.keys(payload).length === 0) {
    throw new BranchError('VALIDATION_ERROR', 400, 'At least one field must be provided');
  }

  return payload;
}

export function parsePatchBranchStatusBody(body: unknown): BranchStatus {
  if (typeof body !== 'object' || body === null) {
    throw new BranchError('VALIDATION_ERROR', 400, 'Request body is required');
  }
  return readBranchStatus((body as Record<string, unknown>).status);
}
