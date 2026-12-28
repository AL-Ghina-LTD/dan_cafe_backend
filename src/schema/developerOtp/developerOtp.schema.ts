import Joi from 'joi';

const phone = Joi.string().trim().min(1).max(32);
const label = Joi.string().trim().min(1).max(100);

/** Fixed messages: Joi's defaults repeat the submitted value, which would expose the code. */
const otp = Joi.any()
  .custom((value, helpers) =>
    typeof value === 'string' && /^\d{6}$/.test(value) ? value : helpers.error('any.invalid'),
  )
  .required()
  .messages({ '*': 'otp must be a 6-digit code' });

export const developerOtpSettingsBodySchema = Joi.object({
  enabled: Joi.boolean().strict().required(),
}).required();

export const createDeveloperOtpEntryBodySchema = Joi.object({
  phone: phone.required(),
  label: label.required(),
  otp,
}).required();

export const updateDeveloperOtpEntryBodySchema = Joi.object({
  phone,
  label,
  isActive: Joi.boolean().strict(),
})
  .min(1)
  .required();

export const changeDeveloperOtpBodySchema = Joi.object({ otp }).required();

export const developerOtpEntryParamsSchema = Joi.object({
  id: Joi.string().uuid().required(),
});

export const listDeveloperOtpAuditsQuerySchema = Joi.object({
  page: Joi.number().integer().min(1).max(100000).default(1),
  limit: Joi.number().integer().min(1).max(50).default(20),
});
