import { MenuError } from '../errors';
import {
  readBoolean,
  readOptionalImageUrl,
  readOptionalString,
  readRequiredString,
  readSortOrder,
} from '../sharedInput';

export type CreateCategoryPayload = {
  code: string;
  nameEn: string;
  nameAr: string;
  descriptionEn: string | null;
  descriptionAr: string | null;
  imageUrl: string | null;
  sortOrder: number;
  isActive: boolean;
};

export function parseCreateCategoryBody(body: unknown): CreateCategoryPayload {
  if (typeof body !== 'object' || body === null) {
    throw new MenuError('CATEGORY_INVALID_DATA', 400, 'Request body is required');
  }
  const raw = body as Record<string, unknown>;
  return {
    code: readRequiredString(raw.code, 'code', 32),
    nameEn: readRequiredString(raw.nameEn, 'nameEn', 255),
    nameAr: readRequiredString(raw.nameAr, 'nameAr', 255),
    descriptionEn: readOptionalString(raw.descriptionEn, 65535),
    descriptionAr: readOptionalString(raw.descriptionAr, 65535),
    imageUrl: readOptionalImageUrl(raw.imageUrl),
    sortOrder: readSortOrder(raw.sortOrder),
    isActive: readBoolean(raw.isActive, 'isActive', true),
  };
}

export type UpdateCategoryPayload = Partial<CreateCategoryPayload>;

export function parseUpdateCategoryBody(body: unknown): UpdateCategoryPayload {
  if (typeof body !== 'object' || body === null) {
    throw new MenuError('CATEGORY_INVALID_DATA', 400, 'Request body is required');
  }
  const raw = body as Record<string, unknown>;
  const payload: UpdateCategoryPayload = {};

  if (raw.code !== undefined) payload.code = readRequiredString(raw.code, 'code', 32);
  if (raw.nameEn !== undefined) payload.nameEn = readRequiredString(raw.nameEn, 'nameEn', 255);
  if (raw.nameAr !== undefined) payload.nameAr = readRequiredString(raw.nameAr, 'nameAr', 255);
  if (raw.descriptionEn !== undefined) {
    payload.descriptionEn = readOptionalString(raw.descriptionEn, 65535);
  }
  if (raw.descriptionAr !== undefined) {
    payload.descriptionAr = readOptionalString(raw.descriptionAr, 65535);
  }
  if (raw.imageUrl !== undefined) payload.imageUrl = readOptionalImageUrl(raw.imageUrl);
  if (raw.sortOrder !== undefined) payload.sortOrder = readSortOrder(raw.sortOrder);
  if (raw.isActive !== undefined) payload.isActive = readBoolean(raw.isActive, 'isActive', true);

  if (Object.keys(payload).length === 0) {
    throw new MenuError('VALIDATION_ERROR', 400, 'At least one field must be provided');
  }
  return payload;
}

export function parseCategoryListFilters(query: Record<string, unknown>): {
  isActive?: boolean;
} {
  const filters: { isActive?: boolean } = {};
  if (query.isActive === undefined) {
    return filters;
  }
  if (query.isActive === 'true') {
    filters.isActive = true;
  } else if (query.isActive === 'false') {
    filters.isActive = false;
  } else {
    throw new MenuError('VALIDATION_ERROR', 400, 'isActive filter must be true or false');
  }
  return filters;
}
