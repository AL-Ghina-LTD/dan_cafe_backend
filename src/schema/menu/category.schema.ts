import Joi from 'joi';

import { MenuError } from '../../modules/menu/errors';
import { validateWithDomain } from '../../middleware/validation/joiDomainError';
import {
  isActiveField,
  optionalImageUrlField,
  optionalTrimmedStringField,
  requiredStringField,
  sortOrderField,
} from './shared.schema';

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

export const createCategoryBodySchema = Joi.object<CreateCategoryPayload>({
  code: requiredStringField('code', 32),
  nameEn: requiredStringField('nameEn', 255),
  nameAr: requiredStringField('nameAr', 255),
  descriptionEn: optionalTrimmedStringField(65535),
  descriptionAr: optionalTrimmedStringField(65535),
  imageUrl: optionalImageUrlField,
  sortOrder: sortOrderField,
  isActive: isActiveField(true),
});

export type UpdateCategoryPayload = Partial<CreateCategoryPayload>;

export const updateCategoryBodySchema = Joi.object<UpdateCategoryPayload>({
  code: requiredStringField('code', 32).optional(),
  nameEn: requiredStringField('nameEn', 255).optional(),
  nameAr: requiredStringField('nameAr', 255).optional(),
  descriptionEn: optionalTrimmedStringField(65535).optional(),
  descriptionAr: optionalTrimmedStringField(65535).optional(),
  imageUrl: optionalImageUrlField.optional(),
  sortOrder: sortOrderField.optional(),
  isActive: isActiveField(true).optional(),
})
  .min(1)
  .messages({ 'object.min': 'At least one field must be provided' });

export const categoryListQuerySchema = Joi.object({
  isActive: Joi.string().valid('true', 'false').optional().messages({
    'any.only': 'isActive filter must be true or false',
  }),
});

export function parseCreateCategoryBody(body: unknown): CreateCategoryPayload {
  if (typeof body !== 'object' || body === null) {
    throw new MenuError('CATEGORY_INVALID_DATA', 400, 'Request body is required');
  }
  return validateWithDomain('menu', createCategoryBodySchema, body, {
    defaultCode: 'CATEGORY_INVALID_DATA',
  });
}

export function parseUpdateCategoryBody(body: unknown): UpdateCategoryPayload {
  if (typeof body !== 'object' || body === null) {
    throw new MenuError('CATEGORY_INVALID_DATA', 400, 'Request body is required');
  }
  return validateWithDomain('menu', updateCategoryBodySchema, body, {
    defaultCode: 'CATEGORY_INVALID_DATA',
  });
}

export function parseCategoryListFilters(query: Record<string, unknown>): {
  isActive?: boolean;
} {
  const validated = validateWithDomain('menu', categoryListQuerySchema, query);
  return toCategoryListFilters(validated);
}

export function toCategoryListFilters(query: { isActive?: 'true' | 'false' }): {
  isActive?: boolean;
} {
  const filters: { isActive?: boolean } = {};
  if (query.isActive === 'true') filters.isActive = true;
  if (query.isActive === 'false') filters.isActive = false;
  return filters;
}
