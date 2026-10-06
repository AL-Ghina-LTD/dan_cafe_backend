import type { Category } from '@prisma/client-organization';

export type CategoryPublic = {
  id: string;
  code: string;
  nameEn: string;
  nameAr: string;
  descriptionEn: string | null;
  descriptionAr: string | null;
  imageUrl: string | null;
  sortOrder: number;
  isActive: boolean;
};

export function toCategoryPublic(category: Category): CategoryPublic {
  return {
    id: category.id,
    code: category.code,
    nameEn: category.nameEn,
    nameAr: category.nameAr,
    descriptionEn: category.descriptionEn,
    descriptionAr: category.descriptionAr,
    imageUrl: category.imageUrl,
    sortOrder: category.sortOrder,
    isActive: category.isActive,
  };
}
