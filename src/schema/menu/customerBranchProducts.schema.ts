import Joi from 'joi';

export type CustomerBranchBestSellingQuery = {
  limit?: number;
};

export const customerBranchBestSellingQuerySchema = Joi.object<CustomerBranchBestSellingQuery>({
  limit: Joi.number().integer().min(1).max(10).default(5).messages({
    'number.base': 'limit must be a number',
    'number.integer': 'limit must be an integer',
    'number.min': 'limit must be at least 1',
    'number.max': 'limit must be at most 10',
  }),
});
