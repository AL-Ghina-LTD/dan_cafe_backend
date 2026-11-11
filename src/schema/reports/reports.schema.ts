import Joi from 'joi';

const uuid = Joi.string().uuid({ version: 'uuidv4' });

export const branchSalesReportQuerySchema = Joi.object({
  branchId: uuid.optional(),
  from: Joi.string().isoDate().required(),
  to: Joi.string().isoDate().required(),
}).custom((value, helpers) => {
  const from = new Date(value.from as string);
  const to = new Date(value.to as string);
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) {
    return helpers.error('any.invalid', { message: 'from and to must be valid ISO dates' });
  }
  if (from > to) {
    return helpers.error('any.invalid', { message: 'from must be before or equal to to' });
  }
  return value;
});

export type BranchSalesReportQuery = {
  branchId?: string;
  from: string;
  to: string;
};
