import Joi from 'joi';

export const addCustomerFavouriteBodySchema = Joi.object({
  productId: Joi.string().uuid({ version: 'uuidv4' }).required(),
}).required();

export type AddCustomerFavouriteBody = {
  productId: string;
};

export const listCustomerFavouritesQuerySchema = Joi.object({
  branchId: Joi.string().uuid({ version: 'uuidv4' }).required(),
}).required();

export type ListCustomerFavouritesQuery = {
  branchId: string;
};