import type { Category, Product } from '@prisma/client-organization';

import {
  toCustomerMenuProduct,
  type CustomerMenuProduct,
  type MenuProductRow,
} from '../menu/customer/branchMenuDto';

type ProductWithCategory = Product & {
  category: Pick<
    Category,
    'id' | 'code' | 'nameEn' | 'nameAr' | 'sortOrder' | 'createdAt' | 'isActive'
  >;
};

export function customerMenuProductFromFavourite(input: {
  product: ProductWithCategory;
  branchIsAvailable: boolean | null;
}): CustomerMenuProduct {
  const productActive = input.product.isActive;
  const categoryActive = input.product.category.isActive;
  const offeredAtBranch = input.branchIsAvailable !== null;
  const isAvailable =
    productActive &&
    categoryActive &&
    offeredAtBranch &&
    input.branchIsAvailable === true;

  const row: MenuProductRow = {
    id: input.product.id,
    code: input.product.code,
    nameEn: input.product.nameEn,
    nameAr: input.product.nameAr,
    descriptionEn: input.product.descriptionEn,
    descriptionAr: input.product.descriptionAr,
    imageUrl: input.product.imageUrl,
    price: input.product.price,
    sortOrder: input.product.sortOrder,
    createdAt: input.product.createdAt,
    category: {
      id: input.product.category.id,
      code: input.product.category.code,
      nameEn: input.product.category.nameEn,
      nameAr: input.product.category.nameAr,
      sortOrder: input.product.category.sortOrder,
      createdAt: input.product.category.createdAt,
    },
    isAvailable,
  };

  return {
    ...toCustomerMenuProduct(row),
    isFavourite: true,
  };
}