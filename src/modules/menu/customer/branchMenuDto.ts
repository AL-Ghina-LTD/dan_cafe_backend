import { formatMoneyValue } from '../money';

export type CustomerMenuBranch = {
  id: string;
  code: string;
  nameEn: string;
  nameAr: string;
};

export type CustomerMenuProduct = {
  id: string;
  code: string;
  nameEn: string;
  nameAr: string;
  descriptionEn: string | null;
  descriptionAr: string | null;
  imageUrl: string | null;
  price: string;
  categoryId: string;
  categoryCode: string;
  /** Branch availability flag (available vs unavailable for ordering). */
  isAvailable: boolean;
  /** Legacy alias of isAvailable for generated clients (no quantity inventory). */
  isInStock: boolean;
  /** True when the authenticated customer saved this product; false for guests. */
  isFavourite: boolean;
};

export type CustomerMenuCategory = {
  id: string;
  code: string;
  nameEn: string;
  nameAr: string;
  products: CustomerMenuProduct[];
};

export type CustomerMenuPagination = {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasNextPage: boolean;
};

export type CustomerBranchMenu = {
  branch: CustomerMenuBranch;
  products: CustomerMenuProduct[];
  pagination: CustomerMenuPagination;
};

export type CustomerBranchMenuLegacy = {
  branch: CustomerMenuBranch;
  categories: CustomerMenuCategory[];
};

export type MenuProductRow = {
  id: string;
  code: string;
  nameEn: string;
  nameAr: string;
  descriptionEn: string | null;
  descriptionAr: string | null;
  imageUrl: string | null;
  price: { toFixed(n: number): string };
  sortOrder: number;
  createdAt: Date;
  category: {
    id: string;
    code: string;
    nameEn: string;
    nameAr: string;
    sortOrder: number;
    createdAt: Date;
  };
  isAvailable: boolean;
};

export function toCustomerMenuProduct(
  row: MenuProductRow,
  options?: { isFavourite?: boolean },
): CustomerMenuProduct {
  return {
    id: row.id,
    code: row.code,
    nameEn: row.nameEn,
    nameAr: row.nameAr,
    descriptionEn: row.descriptionEn,
    descriptionAr: row.descriptionAr,
    imageUrl: row.imageUrl,
    price: formatMoneyValue(row.price),
    categoryId: row.category.id,
    categoryCode: row.category.code,
    isAvailable: row.isAvailable,
    isInStock: row.isAvailable,
    isFavourite: options?.isFavourite ?? false,
  };
}

export function applyFavouriteFlagsToMenuProducts(
  products: CustomerMenuProduct[],
  favouriteProductIds: Set<string>,
): CustomerMenuProduct[] {
  return products.map((product) => ({
    ...product,
    isFavourite: favouriteProductIds.has(product.id),
  }));
}

export function buildCustomerBranchMenu(
  branch: CustomerMenuBranch,
  rows: MenuProductRow[],
): CustomerBranchMenuLegacy {
  const categoryMap = new Map<string, CustomerMenuCategory>();

  for (const row of rows) {
    let category = categoryMap.get(row.category.id);
    if (!category) {
      category = {
        id: row.category.id,
        code: row.category.code,
        nameEn: row.category.nameEn,
        nameAr: row.category.nameAr,
        products: [],
      };
      categoryMap.set(row.category.id, category);
    }
    category.products.push(toCustomerMenuProduct(row));
  }

  const categories = [...categoryMap.values()]
    .filter((category) => category.products.length > 0)
    .sort((a, b) => {
      const sortA = rows.find((r) => r.category.id === a.id)?.category.sortOrder ?? 0;
      const sortB = rows.find((r) => r.category.id === b.id)?.category.sortOrder ?? 0;
      if (sortA !== sortB) return sortA - sortB;
      return a.nameEn.localeCompare(b.nameEn);
    });

  for (const category of categories) {
    category.products.sort((a, b) => {
      const rowA = rows.find((r) => r.id === a.id);
      const rowB = rows.find((r) => r.id === b.id);
      const sortDiff = (rowA?.sortOrder ?? 0) - (rowB?.sortOrder ?? 0);
      if (sortDiff !== 0) return sortDiff;
      return a.nameEn.localeCompare(b.nameEn);
    });
  }

  return { branch, categories };
}
