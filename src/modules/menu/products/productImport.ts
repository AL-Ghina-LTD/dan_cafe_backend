import type { Category, Prisma } from '@prisma/client-organization';

import { createProductBodySchema } from '../../../schema/menu/product.schema';
import type { ProductImportRow } from '../../../schema/menu/productImport.schema';
import { parseMoneyString } from '../money';
import type { CreateProductPayload } from './productInput';

export type ProductImportField = Exclude<keyof ProductImportRow, 'rowNumber'>;
export type ProductImportRowStatus = 'valid' | 'invalid' | 'duplicate';
export type UnmatchedCategoryReason = 'NOT_FOUND' | 'INACTIVE' | 'AMBIGUOUS';

export type ProductImportReport = {
  /** True only when every row is valid: the import is all-or-nothing. */
  canImport: boolean;
  summary: { total: number; valid: number; invalid: number; duplicate: number };
  unmatchedCategories: Array<{
    name: string;
    reason: UnmatchedCategoryReason;
    rowNumbers: number[];
  }>;
  rows: Array<{
    rowNumber: number;
    status: ProductImportRowStatus;
    issues: Array<{ field: ProductImportField; message: string }>;
  }>;
};

type ImportCategory = Pick<Category, 'id' | 'code' | 'nameEn' | 'nameAr' | 'isActive'>;

const FIELD_LABELS: Record<ProductImportField, string> = {
  category: 'Category',
  code: 'Product code',
  nameEn: 'Name (English)',
  nameAr: 'Name (Arabic)',
  price: 'Price (SAR)',
  sortOrder: 'Sort order',
  descriptionEn: 'Description (English)',
  descriptionAr: 'Description (Arabic)',
  imageUrl: 'Image URL',
  isActive: 'Active status',
};

/** Largest value the Decimal(10,2) price column can hold. */
const MAX_PRICE = 99_999_999.99;
const TRUE_VALUES = new Set(['', 'true', 'yes', '1', 'active']);
const FALSE_VALUES = new Set(['false', 'no', '0', 'inactive']);
/** Stand-in so the other fields are still checked when a row's category is unknown. */
const UNRESOLVED_CATEGORY_ID = '00000000-0000-4000-8000-000000000000';

const normalize = (value: string): string => value.trim().replace(/\s+/g, ' ').toLowerCase();

/** Matches by id, then code, then English or Arabic name. Never creates a category. */
function matchCategory(
  raw: string,
  categories: ImportCategory[],
): ImportCategory | UnmatchedCategoryReason {
  const key = normalize(raw);
  const exact =
    categories.find((category) => category.id === key) ??
    categories.find((category) => normalize(category.code) === key);
  const matches = exact
    ? [exact]
    : categories.filter(
        (category) => normalize(category.nameEn) === key || normalize(category.nameAr) === key,
      );
  const active = matches.filter((category) => category.isActive);
  if (active.length > 1) return 'AMBIGUOUS';
  return active[0] ?? (matches.length > 0 ? 'INACTIVE' : 'NOT_FOUND');
}

function categoryMessage(name: string, reason: UnmatchedCategoryReason): string {
  switch (reason) {
    case 'NOT_FOUND':
      return `Category "${name}" does not exist`;
    case 'INACTIVE':
      return `Category "${name}" is inactive`;
    case 'AMBIGUOUS':
      return `More than one category is named "${name}". Use the category code instead`;
  }
}

/** Checks the original text: the shared schema would round "12.345" instead of rejecting it. */
function priceIssue(raw: string): string | null {
  if (!raw) return 'Price (SAR) is required';
  try {
    const price = Number(parseMoneyString(raw));
    if (price <= 0) return 'Price (SAR) must be greater than 0';
    if (price > MAX_PRICE) return 'Price (SAR) is too large';
    return null;
  } catch {
    return 'Price (SAR) must be a number with up to 2 decimal places, for example 18.00';
  }
}

/** Checks every row against current categories and products, without writing anything. */
export async function analyzeProductImport(
  db: Prisma.TransactionClient,
  rows: ProductImportRow[],
): Promise<{ report: ProductImportReport; products: CreateProductPayload[] }> {
  const codes = [...new Set(rows.map((row) => row.code).filter(Boolean))];
  const categories = await db.category.findMany({
    select: { id: true, code: true, nameEn: true, nameAr: true, isActive: true },
  });
  const existing = await db.product.findMany({
    where: { code: { in: codes, mode: 'insensitive' } },
    select: { code: true },
  });

  const existingCodes = new Set(existing.map((product) => normalize(product.code)));
  const firstRowByCode = new Map<string, number>();
  const unmatched = new Map<string, ProductImportReport['unmatchedCategories'][number]>();
  const products: CreateProductPayload[] = [];
  const summary = { total: rows.length, valid: 0, invalid: 0, duplicate: 0 };

  const reportRows = rows.map((row): ProductImportReport['rows'][number] => {
    const issues: Array<{ field: ProductImportField; message: string }> = [];
    const add = (field: ProductImportField, message: string) => issues.push({ field, message });

    let categoryId = UNRESOLVED_CATEGORY_ID;
    if (!row.category) {
      add('category', 'Category is required');
    } else {
      const match = matchCategory(row.category, categories);
      if (typeof match === 'string') {
        add('category', categoryMessage(row.category, match));
        const key = normalize(row.category);
        const entry = unmatched.get(key) ?? { name: row.category, reason: match, rowNumbers: [] };
        entry.rowNumbers.push(row.rowNumber);
        unmatched.set(key, entry);
      } else {
        categoryId = match.id;
      }
    }

    const badPrice = priceIssue(row.price);
    if (badPrice) add('price', badPrice);

    const sortOrderValid = /^\d{0,9}$/.test(row.sortOrder);
    if (!sortOrderValid) add('sortOrder', 'Sort order must be a whole number of 0 or more');

    const active = row.isActive.toLowerCase();
    if (!TRUE_VALUES.has(active) && !FALSE_VALUES.has(active)) {
      add('isActive', 'Active status must be true or false');
    }

    // Same rules as creating a single product.
    const { error, value } = createProductBodySchema.validate(
      {
        categoryId,
        code: row.code,
        nameEn: row.nameEn,
        nameAr: row.nameAr,
        descriptionEn: row.descriptionEn,
        descriptionAr: row.descriptionAr,
        imageUrl: row.imageUrl,
        price: badPrice ? '1.00' : row.price,
        sortOrder: sortOrderValid ? Number(row.sortOrder) : 0,
        isActive: !FALSE_VALUES.has(active),
      },
      { abortEarly: false },
    );
    for (const detail of error?.details ?? []) {
      const field = detail.path[0] as ProductImportField;
      const message = String(detail.context?.message ?? detail.message).replace(/"/g, '');
      add(field, message.replace(field, FIELD_LABELS[field]));
    }

    const invalid = issues.length > 0;
    if (row.code) {
      const key = normalize(row.code);
      const firstRow = firstRowByCode.get(key);
      if (existingCodes.has(key)) {
        add('code', `Product code "${row.code}" already exists`);
      } else if (firstRow !== undefined) {
        add('code', `Product code "${row.code}" is already used in row ${firstRow}`);
      }
      if (firstRow === undefined) firstRowByCode.set(key, row.rowNumber);
    }

    const status = invalid ? 'invalid' : issues.length > 0 ? 'duplicate' : 'valid';
    summary[status] += 1;
    if (status === 'valid') products.push(value as CreateProductPayload);
    return { rowNumber: row.rowNumber, status, issues };
  });

  return {
    report: {
      canImport: rows.length > 0 && summary.valid === rows.length,
      summary,
      unmatchedCategories: [...unmatched.values()],
      rows: reportRows,
    },
    products,
  };
}
