import Joi from 'joi';

import { MEMBERSHIP_TOKEN_PREFIX } from '../../modules/membership/membershipToken';

const membershipTokenBody = Joi.string()
  .trim()
  .min(MEMBERSHIP_TOKEN_PREFIX.length + 22)
  .max(64)
  .required()
  .messages({
    'any.required': 'membershipToken is required',
    'string.empty': 'membershipToken is required',
  });

export const membershipLookupBodySchema = Joi.object({
  membershipToken: membershipTokenBody,
}).required();
