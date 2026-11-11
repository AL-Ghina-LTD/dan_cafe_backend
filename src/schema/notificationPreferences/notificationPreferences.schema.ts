import Joi from 'joi';

export const patchNotificationPreferencesBodySchema = Joi.object({
  orderManagement: Joi.boolean(),
  systemAlerts: Joi.boolean(),
  loyaltyRewards: Joi.boolean(),
  promotions: Joi.boolean(),
  generalUpdates: Joi.boolean(),
})
  .min(1)
  .messages({
    'object.min': 'At least one preference field must be provided',
  });

export type PatchNotificationPreferencesBody = {
  orderManagement?: boolean;
  systemAlerts?: boolean;
  loyaltyRewards?: boolean;
  promotions?: boolean;
  generalUpdates?: boolean;
};
