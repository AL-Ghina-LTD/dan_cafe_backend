import Joi from 'joi';

import { MenuError } from '../../modules/menu/errors';
import { parseMoneyString } from '../../modules/menu/money';
import { parseMenuIdParam } from '../../modules/menu/parseMenuId';
import { validateWithDomain } from '../../middleware/validation/joiDomainError';
import {
  isActiveField,
  optionalImageUrlField,
  optionalTrimmedStringField,
  requiredStringField,
  sortOrderField,
} from './shared.schema';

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
  isCupRewardEligible: boolean;
};

const priceField = Joi.alternatives()
  .try(Joi.number(), Joi.string())
  .required()
  .custom((value) => parseMoneyString(value));

function menuUuidField(label: string, required: boolean) {
  let schema = Joi.string().custom((value, helpers) => {
    try {
      return parseMenuIdParam(String(value), label);
    } catch (error) {
      if (error instanceof MenuError) {
        return helpers.error('any.invalid', { message: error.message, menuCode: error.code });
      }
      throw error;
    }
  });
  if (required) {
    schema = schema.required().messages({ 'any.required': `${label} is required` });
  } else {
    schema = schema.optional();
  }
  return schema;
}

export const createProductBodySchema = Joi.object<CreateProductPayload>({
  categoryId: menuUuidField('categoryId', true),
  code: requiredStringField('code', 64),
  nameEn: requiredStringField('nameEn', 255),
  nameAr: requiredStringField('nameAr', 255),
  descriptionEn: optionalTrimmedStringField(65535),
  descriptionAr: optionalTrimmedStringField(65535),
  imageUrl: optionalImageUrlField,
  price: priceField,
  sortOrder: sortOrderField,
  isActive: isActiveField(true),
  isCupRewardEligible: Joi.boolean().default(false),
});

export type UpdateProductPayload = Partial<Omit<CreateProductPayload, 'categoryId'>> & {
  categoryId?: string;
};

export const updateProductBodySchema = Joi.object<UpdateProductPayload>({
  categoryId: menuUuidField('categoryId', false),
  code: requiredStringField('code', 64).optional(),
  nameEn: requiredStringField('nameEn', 255).optional(),
  nameAr: requiredStringField('nameAr', 255).optional(),
  descriptionEn: optionalTrimmedStringField(65535).optional(),
  descriptionAr: optionalTrimmedStringField(65535).optional(),
  imageUrl: optionalImageUrlField.optional(),
  price: priceField.optional(),
  sortOrder: sortOrderField.optional(),
  isActive: isActiveField(true).optional(),
  isCupRewardEligible: Joi.boolean().optional(),
})
  .min(1)
  .messages({ 'object.min': 'At least one field must be provided' });

export const productListQuerySchema = Joi.object({
  categoryId: menuUuidField('categoryId', false),
  isActive: Joi.string().valid('true', 'false').optional().messages({
    'any.only': 'isActive filter must be true or false',
  }),
  search: Joi.string().trim().max(128).optional().messages({
    'string.max': 'search is too long',
  }),
});

export type ProductListFilters = {
  categoryId?: string;
  isActive?: boolean;
  search?: string;
};

export function parseCreateProductBody(body: unknown): CreateProductPayload {
  if (typeof body !== 'object' || body === null) {
    throw new MenuError('PRODUCT_INVALID_DATA', 400, 'Request body is required');
  }
  const raw = body as Record<string, unknown>;
  if (raw.categoryId === undefined) {
    throw new MenuError('VALIDATION_ERROR', 400, 'categoryId is required');
  }
  const parsed = validateWithDomain('menu', createProductBodySchema, body, {
    defaultCode: 'PRODUCT_INVALID_DATA',
  });
  parsed.categoryId = parseMenuIdParam(String(raw.categoryId), 'categoryId');
  return parsed;
}

export function parseUpdateProductBody(body: unknown): UpdateProductPayload {
  if (typeof body !== 'object' || body === null) {
    throw new MenuError('PRODUCT_INVALID_DATA', 400, 'Request body is required');
  }
  const raw = body as Record<string, unknown>;
  const payload = validateWithDomain('menu', updateProductBodySchema, body, {
    defaultCode: 'PRODUCT_INVALID_DATA',
  });
  if (raw.categoryId !== undefined) {
    payload.categoryId = parseMenuIdParam(String(raw.categoryId), 'categoryId');
  }
  return payload;
}

export function parseProductListFilters(query: Record<string, unknown>): ProductListFilters {
  const validated = validateWithDomain('menu', productListQuerySchema, query);
  return toProductListFilters(validated);
}

export function toProductListFilters(query: {
  categoryId?: string;
  isActive?: 'true' | 'false';
  search?: string;
}): ProductListFilters {
  const filters: ProductListFilters = {};
  if (query.categoryId !== undefined) {
    filters.categoryId = query.categoryId;
  }
  if (query.isActive === 'true') filters.isActive = true;
  if (query.isActive === 'false') filters.isActive = false;
  if (query.search !== undefined && query.search.length > 0) {
    filters.search = query.search;
  }
  return filters;
}
