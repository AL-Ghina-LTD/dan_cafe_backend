export type CupEligibleLineCandidate = {
  productId: string;
  productNameEn: string;
  productNameAr: string;
  unitPriceAmountMinor: number;
  isCupRewardEligible: boolean;
};

export type SelectedCupRewardLine = {
  productId: string;
  productNameEn: string;
  productNameAr: string;
  discountMinor: number;
};

export function selectLowestPriceEligibleCupLine(
  lines: CupEligibleLineCandidate[],
): SelectedCupRewardLine | null {
  const eligible = lines.filter((line) => line.isCupRewardEligible);
  if (eligible.length === 0) {
    return null;
  }

  const best = eligible.reduce((min, line) =>
    line.unitPriceAmountMinor < min.unitPriceAmountMinor ? line : min,
  );

  return {
    productId: best.productId,
    productNameEn: best.productNameEn,
    productNameAr: best.productNameAr,
    discountMinor: best.unitPriceAmountMinor,
  };
}
