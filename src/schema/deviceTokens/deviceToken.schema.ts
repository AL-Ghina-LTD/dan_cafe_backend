import Joi from 'joi';

export const registerDeviceTokenBodySchema = Joi.object({
  fcmToken: Joi.string().trim().min(32).max(512).required(),
  installationId: Joi.string()
    .trim()
    .min(8)
    .max(128)
    .pattern(/^[A-Za-z0-9._:-]+$/)
    .required()
    .messages({
      'string.pattern.base': 'installationId format is invalid',
    }),
  platform: Joi.string().trim().valid('android', 'ios').required(),
  appVersion: Joi.string().trim().max(64).allow(null, ''),
  locale: Joi.string().trim().valid('en', 'ar').required(),
});

export const revokeDeviceTokenBodySchema = Joi.object({
  installationId: Joi.string()
    .trim()
    .min(8)
    .max(128)
    .pattern(/^[A-Za-z0-9._:-]+$/)
    .required()
    .messages({
      'string.pattern.base': 'installationId format is invalid',
    }),
});

export type RegisterDeviceTokenBody = {
  fcmToken: string;
  installationId: string;
  platform: 'android' | 'ios';
  appVersion?: string | null;
  locale: 'en' | 'ar';
};

export type RevokeDeviceTokenBody = {
  installationId: string;
};
