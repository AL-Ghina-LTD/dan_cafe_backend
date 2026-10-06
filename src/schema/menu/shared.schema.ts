import Joi from 'joi';

const IMAGE_URL_RE = /^https?:\/\/.+/i;

export const requiredStringField = (field: string, maxLen: number) =>
  Joi.string()
    .trim()
    .min(1)
    .max(maxLen)
    .required()
    .messages({
      'any.required': `${field} is required`,
      'string.empty': `${field} is required`,
      'string.max': `${field} is too long`,
    });

export const optionalTrimmedStringField = (maxLen: number) =>
  Joi.string()
    .trim()
    .max(maxLen)
    .allow('', null)
    .empty('')
    .default(null)
    .custom((value) => (value === '' || value === null ? null : value));

export const optionalImageUrlField = Joi.string()
  .trim()
  .max(2048)
  .allow('', null)
  .empty('')
  .default(null)
  .custom((value, helpers) => {
    if (value === null || value === '') {
      return null;
    }
    if (!IMAGE_URL_RE.test(value)) {
      return helpers.error('any.invalid', {
        message: 'imageUrl must be an http or https URL',
        menuCode: 'VALIDATION_ERROR',
      });
    }
    return value;
  });

export const sortOrderField = Joi.number().integer().default(0).messages({
  'number.base': 'sortOrder must be an integer',
  'number.integer': 'sortOrder must be an integer',
});

export const isActiveField = (defaultValue: boolean) =>
  Joi.boolean().default(defaultValue).messages({
    'boolean.base': 'isActive must be a boolean',
  });

export const isActivePatchBodySchema = Joi.object({
  isActive: Joi.boolean().required().messages({
    'boolean.base': 'isActive must be a boolean',
    'any.required': 'isActive must be a boolean',
  }),
});
