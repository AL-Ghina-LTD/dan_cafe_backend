export type BranchStockItemPublic = {
  productId: string;
  productCode: string;
  productNameEn: string;
  productNameAr: string;
  productIsActive: boolean;
  isOffered: true;
  isAvailable: boolean;
  quantity: number;
};

export type BranchStockListPublic = {
  branchId: string;
  items: BranchStockItemPublic[];
};
