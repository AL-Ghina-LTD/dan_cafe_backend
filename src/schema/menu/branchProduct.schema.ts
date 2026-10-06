import Joi from 'joi';

import { MenuError } from '../../modules/menu/errors';
import { validateWithDomain } from '../../middleware/validation/joiDomainError';

export type UpsertBranchProductPayload = {
  isOffered: boolean;
  isAvailable: boolean;
};

export const upsertBranchProductBodySchema = Joi.object<UpsertBranchProductPayload>({
  isOffered: Joi.boolean().required().messages({
    'any.required': 'isOffered is required',
    'boolean.base': 'isOffered must be a boolean',
  }),
  isAvailable: Joi.boolean().optional().messages({
    'boolean.base': 'isAvailable must be a boolean',
  }),
}).custom((value, helpers) => {
  const isOffered = value.isOffered as boolean;
  const isAvailable =
    value.isAvailable === undefined ? isOffered : (value.isAvailable as boolean);
  if (!isOffered && isAvailable) {
    return helpers.error('any.invalid', {
      message: 'isAvailable must be false when isOffered is false',
      menuCode: 'BRANCH_PRODUCT_INVALID_DATA',
    });
  }
  return { isOffered, isAvailable };
});

export function parseUpsertBranchProductBody(body: unknown): UpsertBranchProductPayload {
  if (typeof body !== 'object' || body === null) {
    throw new MenuError('BRANCH_PRODUCT_INVALID_DATA', 400, 'Request body is required');
  }
  return validateWithDomain('menu', upsertBranchProductBodySchema, body, {
    defaultCode: 'BRANCH_PRODUCT_INVALID_DATA',
  });
}
