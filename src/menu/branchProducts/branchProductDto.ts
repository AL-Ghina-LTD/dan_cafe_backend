import { toProductPublic, type ProductPublic } from '../products/productDto';

export type BranchProductAdminItem = {
  product: ProductPublic;
  isOffered: boolean;
  isAvailable: boolean;
};

type ProductRow = Parameters<typeof toProductPublic>[0];

export function toBranchProductAdminItem(
  product: ProductRow,
  offering: { isAvailable: boolean } | undefined,
): BranchProductAdminItem {
  return {
    product: toProductPublic(product),
    isOffered: offering !== undefined,
    isAvailable: offering?.isAvailable ?? false,
  };
}
