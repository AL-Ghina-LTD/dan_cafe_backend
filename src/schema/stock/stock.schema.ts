import Joi from 'joi';

import { MAX_BRANCH_PRODUCT_STOCK_QUANTITY } from '../../modules/stock/stockLimits';

export const setBranchProductStockBodySchema = Joi.object({
  quantity: Joi.number()
    .integer()
    .min(0)
    .max(MAX_BRANCH_PRODUCT_STOCK_QUANTITY)
    .required(),
}).required();

export const branchStockParamsSchema = Joi.object({
  branchId: Joi.string().uuid({ version: 'uuidv4' }).required(),
});

export const branchStockProductParamsSchema = Joi.object({
  branchId: Joi.string().uuid({ version: 'uuidv4' }).required(),
  productId: Joi.string().uuid({ version: 'uuidv4' }).required(),
});
