import Joi from 'joi';

export const authLogoutBodySchema = Joi.object({
  refreshToken: Joi.string().trim().min(1).required(),
  installationId: Joi.string()
    .trim()
    .min(8)
    .max(128)
    .pattern(/^[A-Za-z0-9._:-]+$/)
    .optional()
    .messages({
      'string.pattern.base': 'installationId format is invalid',
    }),
});

export type AuthLogoutBody = {
  refreshToken: string;
  installationId?: string;
};
