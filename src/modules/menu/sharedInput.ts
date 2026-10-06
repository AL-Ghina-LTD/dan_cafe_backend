import { validateWithDomain } from '../../middleware/validation/joiDomainError';
import { isActivePatchBodySchema } from '../../schema/menu/shared.schema';
import { MenuError } from './errors';

const IMAGE_URL_RE = /^https?:\/\/.+/i;

export function readRequiredString(raw: unknown, field: string, maxLen: number): string {
  if (typeof raw !== 'string') {
    throw new MenuError('VALIDATION_ERROR', 400, `${field} is required`);
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    throw new MenuError('VALIDATION_ERROR', 400, `${field} is required`);
  }
  if (trimmed.length > maxLen) {
    throw new MenuError('VALIDATION_ERROR', 400, `${field} is too long`);
  }
  return trimmed;
}

export function readOptionalString(raw: unknown, maxLen: number): string | null {
  if (raw === undefined || raw === null) {
    return null;
  }
  if (typeof raw !== 'string') {
    throw new MenuError('VALIDATION_ERROR', 400, 'Invalid string field');
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return null;
  }
  if (trimmed.length > maxLen) {
    throw new MenuError('VALIDATION_ERROR', 400, 'Field value is too long');
  }
  return trimmed;
}

export function readOptionalImageUrl(raw: unknown): string | null {
  const url = readOptionalString(raw, 2048);
  if (url && !IMAGE_URL_RE.test(url)) {
    throw new MenuError('VALIDATION_ERROR', 400, 'imageUrl must be an http or https URL');
  }
  return url;
}

export function readSortOrder(raw: unknown, defaultValue = 0): number {
  if (raw === undefined) {
    return defaultValue;
  }
  if (typeof raw !== 'number' || !Number.isInteger(raw)) {
    throw new MenuError('VALIDATION_ERROR', 400, 'sortOrder must be an integer');
  }
  return raw;
}

export function readBoolean(raw: unknown, field: string, defaultValue: boolean): boolean {
  if (raw === undefined) {
    return defaultValue;
  }
  if (typeof raw !== 'boolean') {
    throw new MenuError('VALIDATION_ERROR', 400, `${field} must be a boolean`);
  }
  return raw;
}

export function readIsActivePatch(raw: unknown): boolean {
  if (typeof raw !== 'object' || raw === null) {
    throw new MenuError('VALIDATION_ERROR', 400, 'Request body is required');
  }
  const parsed = validateWithDomain('menu', isActivePatchBodySchema, raw);
  return parsed.isActive;
}
