import Joi from 'joi';

import { BranchError } from '../../modules/branches/errors';
import {
  parseOpeningHoursInput,
  type ParsedOpeningHour,
} from '../../modules/branches/admin/openingHoursInput';

export const openingHoursBodySchema = Joi.array()
  .min(1)
  .required()
  .custom((value, helpers) => {
    try {
      return parseOpeningHoursInput(value);
    } catch (error) {
      if (error instanceof BranchError) {
        return helpers.error('openingHours.invalid', {
          message: error.message,
          branchCode: error.code,
        });
      }
      throw error;
    }
  }, 'opening hours rules')
  .messages({
    'array.min': 'openingHours must be a non-empty array',
    'any.required': 'openingHours must be a non-empty array',
  });

export type { ParsedOpeningHour };
