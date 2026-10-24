import type { Product } from '@prisma/client-organization';

import { formatMoneyValue } from '../money';

export type ProductCategorySummary = {
  id: string;
  code: string;
  nameEn: string;
  nameAr: string;
};

type ProductWithCategorySummary = Product & {
  category: ProductCategorySummary;
};

export type ProductPublic = {
  id: string;
  code: string;
  nameEn: string;
  nameAr: string;
  descriptionEn: string | null;
  descriptionAr: string | null;
  imageUrl: string | null;
  price: string;
  isActive: boolean;
  isCupRewardEligible: boolean;
  sortOrder: number;
  category: ProductCategorySummary;
};

export function toProductPublic(product: ProductWithCategorySummary): ProductPublic {
  return {
    id: product.id,
    code: product.code,
    nameEn: product.nameEn,
    nameAr: product.nameAr,
    descriptionEn: product.descriptionEn,
    descriptionAr: product.descriptionAr,
    imageUrl: product.imageUrl,
    price: formatMoneyValue(product.price),
    isActive: product.isActive,
    isCupRewardEligible: product.isCupRewardEligible,
    sortOrder: product.sortOrder,
    category: product.category,
  };
}
