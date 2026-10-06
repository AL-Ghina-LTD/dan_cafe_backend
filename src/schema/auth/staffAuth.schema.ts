import Joi from 'joi';

export type StaffLoginBody = {
  email: string;
  password: string;
};

export const staffLoginBodySchema = Joi.object<StaffLoginBody>({
  email: Joi.string()
    .required()
    .custom((value, helpers) => {
      if (typeof value !== 'string') {
        return helpers.error('any.invalid', { message: 'Email is required' });
      }
      const trimmed = value.trim();
      if (trimmed.length === 0) {
        return helpers.error('any.invalid', { message: 'Email is required' });
      }
      if (trimmed.length > 255) {
        return helpers.error('any.invalid', { message: 'Email is too long' });
      }
      return trimmed.toLowerCase();
    })
    .messages({
      'any.required': 'Email is required',
    }),
  password: Joi.string()
    .required()
    .custom((value, helpers) => {
      if (typeof value !== 'string' || value.length === 0) {
        return helpers.error('any.invalid', { message: 'Password is required' });
      }
      if (value.length > 512) {
        return helpers.error('any.invalid', { message: 'Password is too long' });
      }
      return value;
    })
    .messages({
      'any.required': 'Password is required',
    }),
});
