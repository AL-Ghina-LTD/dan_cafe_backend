import Joi from 'joi';

import { ALL_BUSINESS_CONFIG_KEYS } from '../../modules/businessConfig/registry';

export const updateBusinessSettingsBodySchema = Joi.object({
  settings: Joi.array()
    .items(
      Joi.object({
        key: Joi.string()
          .valid(...ALL_BUSINESS_CONFIG_KEYS)
          .required(),
        value: Joi.alternatives().try(Joi.boolean(), Joi.number().integer()).required(),
      }).required(),
    )
    .min(1)
    .required(),
}).required();

export const listBusinessConfigAuditsQuerySchema = Joi.object({
  page: Joi.number().integer().min(1).optional(),
  limit: Joi.number().integer().min(1).max(50).optional(),
  configKey: Joi.string().valid(...ALL_BUSINESS_CONFIG_KEYS).optional(),
});
