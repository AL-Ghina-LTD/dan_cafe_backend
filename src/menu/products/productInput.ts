import { MenuError } from '../errors';
import { parseMenuIdParam } from '../parseMenuId';
import { parseMoneyString } from '../money';
import {
  readBoolean,
  readOptionalImageUrl,
  readOptionalString,
  readRequiredString,
  readSortOrder,
} from '../sharedInput';

export type CreateProductPayload = {
  categoryId: string;
  code: string;
  nameEn: string;
  nameAr: string;
  descriptionEn: string | null;
  descriptionAr: string | null;
  imageUrl: string | null;
  price: string;
  sortOrder: number;
  isActive: boolean;
};

export function parseCreateProductBody(body: unknown): CreateProductPayload {
  if (typeof body !== 'object' || body === null) {
    throw new MenuError('PRODUCT_INVALID_DATA', 400, 'Request body is required');
  }
  const raw = body as Record<string, unknown>;
  if (raw.categoryId === undefined) {
    throw new MenuError('VALIDATION_ERROR', 400, 'categoryId is required');
  }
  const categoryId = parseMenuIdParam(String(raw.categoryId), 'categoryId');

  return {
    categoryId,
    code: readRequiredString(raw.code, 'code', 64),
    nameEn: readRequiredString(raw.nameEn, 'nameEn', 255),
    nameAr: readRequiredString(raw.nameAr, 'nameAr', 255),
    descriptionEn: readOptionalString(raw.descriptionEn, 65535),
    descriptionAr: readOptionalString(raw.descriptionAr, 65535),
    imageUrl: readOptionalImageUrl(raw.imageUrl),
    price: parseMoneyString(raw.price),
    sortOrder: readSortOrder(raw.sortOrder),
    isActive: readBoolean(raw.isActive, 'isActive', true),
  };
}

export type UpdateProductPayload = Partial<Omit<CreateProductPayload, 'categoryId'>> & {
  categoryId?: string;
};

export function parseUpdateProductBody(body: unknown): UpdateProductPayload {
  if (typeof body !== 'object' || body === null) {
    throw new MenuError('PRODUCT_INVALID_DATA', 400, 'Request body is required');
  }
  const raw = body as Record<string, unknown>;
  const payload: UpdateProductPayload = {};

  if (raw.categoryId !== undefined) {
    payload.categoryId = parseMenuIdParam(String(raw.categoryId), 'categoryId');
  }
  if (raw.code !== undefined) payload.code = readRequiredString(raw.code, 'code', 64);
  if (raw.nameEn !== undefined) payload.nameEn = readRequiredString(raw.nameEn, 'nameEn', 255);
  if (raw.nameAr !== undefined) payload.nameAr = readRequiredString(raw.nameAr, 'nameAr', 255);
  if (raw.descriptionEn !== undefined) {
    payload.descriptionEn = readOptionalString(raw.descriptionEn, 65535);
  }
  if (raw.descriptionAr !== undefined) {
    payload.descriptionAr = readOptionalString(raw.descriptionAr, 65535);
  }
  if (raw.imageUrl !== undefined) payload.imageUrl = readOptionalImageUrl(raw.imageUrl);
  if (raw.price !== undefined) payload.price = parseMoneyString(raw.price);
  if (raw.sortOrder !== undefined) payload.sortOrder = readSortOrder(raw.sortOrder);
  if (raw.isActive !== undefined) payload.isActive = readBoolean(raw.isActive, 'isActive', true);

  if (Object.keys(payload).length === 0) {
    throw new MenuError('VALIDATION_ERROR', 400, 'At least one field must be provided');
  }
  return payload;
}

export type ProductListFilters = {
  categoryId?: string;
  isActive?: boolean;
  search?: string;
};

export function parseProductListFilters(query: Record<string, unknown>): ProductListFilters {
  const filters: ProductListFilters = {};

  if (query.categoryId !== undefined) {
    filters.categoryId = parseMenuIdParam(String(query.categoryId), 'categoryId');
  }
  if (query.isActive !== undefined) {
    if (query.isActive === 'true') filters.isActive = true;
    else if (query.isActive === 'false') filters.isActive = false;
    else {
      throw new MenuError('VALIDATION_ERROR', 400, 'isActive filter must be true or false');
    }
  }
  if (query.search !== undefined) {
    if (typeof query.search !== 'string') {
      throw new MenuError('VALIDATION_ERROR', 400, 'search must be a string');
    }
    const trimmed = query.search.trim();
    if (trimmed.length > 128) {
      throw new MenuError('VALIDATION_ERROR', 400, 'search is too long');
    }
    if (trimmed.length > 0) {
      filters.search = trimmed;
    }
  }
  return filters;
}
