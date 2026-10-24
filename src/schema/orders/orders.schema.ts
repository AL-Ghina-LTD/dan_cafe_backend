import Joi from 'joi';

const uuid = Joi.string().uuid({ version: 'uuidv4' });

export const createOrderBodySchema = Joi.object({
  branchId: uuid.required(),
  pickupAt: Joi.string().isoDate().required(),
  items: Joi.array()
    .items(
      Joi.object({
        productId: uuid.required(),
        quantity: Joi.number().integer().min(1).max(20).required(),
      }),
    )
    .min(1)
    .max(30)
    .required(),
  customerNote: Joi.string().trim().max(500).allow('', null).optional(),
  loyaltyPointsToRedeem: Joi.number().integer().min(0).optional(),
  useCupReward: Joi.boolean().optional(),
}).required();

export const listCustomerOrdersQuerySchema = Joi.object({
  page: Joi.number().integer().min(1).optional(),
  limit: Joi.number().integer().min(1).max(50).optional(),
});

export const listAdminOrdersQuerySchema = Joi.object({
  branchId: uuid.optional(),
  status: Joi.string()
    .valid('PENDING', 'CONFIRMED', 'PREPARING', 'READY', 'COMPLETED', 'CANCELLED')
    .optional(),
  paymentStatus: Joi.string().valid('UNPAID', 'PENDING', 'PAID', 'FAILED', 'REFUNDED').optional(),
  orderNumber: Joi.string().trim().max(32).optional(),
  page: Joi.number().integer().min(1).optional(),
  limit: Joi.number().integer().min(1).max(50).optional(),
});

export const orderIdParamSchema = Joi.object({
  orderId: uuid.required(),
});

export const declineOrderBodySchema = Joi.object({
  reason: Joi.string().trim().max(500).allow('', null).optional(),
}).optional();

export const cancelOrderBodySchema = Joi.object({
  reason: Joi.string().trim().max(500).allow('', null).optional(),
}).optional();

export const cancellationRequestBodySchema = Joi.object({
  reason: Joi.string().trim().max(500).allow('', null).optional(),
}).optional();

export const cancellationReviewBodySchema = Joi.object({
  reviewNote: Joi.string().trim().max(500).allow('', null).optional(),
}).optional();

export const fulfillmentStatusBodySchema = Joi.object({
  status: Joi.string().valid('PREPARING', 'READY', 'COMPLETED').required(),
}).required();

export type CreateOrderBody = {
  branchId: string;
  pickupAt: string;
  items: Array<{ productId: string; quantity: number }>;
  customerNote?: string | null;
  loyaltyPointsToRedeem?: number;
  useCupReward?: boolean;
};
