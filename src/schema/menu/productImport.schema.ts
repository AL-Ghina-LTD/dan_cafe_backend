import Joi from 'joi';

export const MAX_PRODUCT_IMPORT_ROWS = 500;

/** One CSV row with its original text. Values are checked per row so every problem is reported. */
export type ProductImportRow = {
  rowNumber: number;
  category: string;
  code: string;
  nameEn: string;
  nameAr: string;
  price: string;
  sortOrder: string;
  descriptionEn: string;
  descriptionAr: string;
  imageUrl: string;
  isActive: string;
};

export type ProductImportPayload = { rows: ProductImportRow[] };

const cell = Joi.string().trim().allow('').default('');

export const productImportBodySchema = Joi.object<ProductImportPayload>({
  rows: Joi.array()
    .items(
      Joi.object({
        rowNumber: Joi.number().integer().min(1).required(),
        category: cell,
        code: cell,
        nameEn: cell,
        nameAr: cell,
        price: cell,
        sortOrder: cell,
        descriptionEn: cell,
        descriptionAr: cell,
        imageUrl: cell,
        isActive: cell,
      }),
    )
    .min(1)
    .max(MAX_PRODUCT_IMPORT_ROWS)
    .required()
    .messages({
      'any.required': 'rows is required',
      'array.min': 'The file has no products',
      'array.max': `A file can contain at most ${MAX_PRODUCT_IMPORT_ROWS} products`,
    }),
});
