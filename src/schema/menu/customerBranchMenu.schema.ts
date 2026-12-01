import Joi from 'joi';

import { parseMenuIdParam } from '../../modules/menu/parseMenuId';
import { MenuError } from '../../modules/menu/errors';

export type CustomerBranchMenuQuery = {
  page?: number;
  limit?: number;
  search?: string;
  categoryId?: string;
  excludeCategoryCodes?: string[];
};

function menuUuidField(label: string) {
  return Joi.string()
    .optional()
    .custom((value, helpers) => {
      try {
        return parseMenuIdParam(String(value), label);
      } catch (error) {
        if (error instanceof MenuError) {
          return helpers.error('any.invalid', { message: error.message, menuCode: error.code });
        }
        throw error;
      }
    });
}

export const customerBranchMenuQuerySchema = Joi.object<CustomerBranchMenuQuery>({
  page: Joi.number().integer().min(1).default(1).messages({
    'number.base': 'page must be a number',
    'number.integer': 'page must be an integer',
    'number.min': 'page must be at least 1',
  }),
  limit: Joi.number()
    .integer()
    .min(1)
    .max(50)
    .default(20)
    .messages({
      'number.base': 'limit must be a number',
      'number.integer': 'limit must be an integer',
      'number.min': 'limit must be at least 1',
      'number.max': 'limit must be at most 50',
    }),
  search: Joi.string().trim().max(128).optional().allow('').messages({
    'string.max': 'search must be at most 128 characters',
  }),
  categoryId: menuUuidField('categoryId'),
  excludeCategoryCodes: Joi.alternatives()
    .try(
      Joi.array().items(Joi.string().trim().max(64)),
      Joi.string().trim().max(64),
    )
    .custom((value) => {
      if (value === undefined || value === null || value === '') return undefined;
      const list = Array.isArray(value) ? value : [value];
      return list.map((v) => String(v).trim()).filter((v) => v.length > 0);
    })
    .optional(),
});
