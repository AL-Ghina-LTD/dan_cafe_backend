import { CupRewardError } from './errors';
import type { CupRewardConfigSnapshot } from './cupRewardConfig';
import {
  selectLowestPriceEligibleCupLine,
  type CupEligibleLineCandidate,
} from './selectLowestPriceEligibleCupLine';

export type ValidatedCupRewardRedemption = {
  discountMinor: number;
  productId: string;
  productNameEn: string;
  productNameAr: string;
};

export function validateCupRewardRedemption(input: {
  useCupReward: boolean;
  config: CupRewardConfigSnapshot;
  availableFreeCups: number;
  lineCandidates: CupEligibleLineCandidate[];
}): ValidatedCupRewardRedemption | null {
  if (!input.useCupReward) {
    return null;
  }

  if (!input.config.enabled) {
    throw new CupRewardError('CUP_REWARD_DISABLED', 400, 'Cup rewards are not enabled');
  }

  if (input.availableFreeCups <= 0) {
    throw new CupRewardError(
      'CUP_REWARD_NOT_AVAILABLE',
      400,
      'No free cup reward is available',
    );
  }

  const selected = selectLowestPriceEligibleCupLine(input.lineCandidates);
  if (!selected) {
    throw new CupRewardError(
      'CUP_REWARD_NO_ELIGIBLE_PRODUCT',
      400,
      'Cart has no product eligible for the cup reward',
    );
  }

  return {
    discountMinor: selected.discountMinor,
    productId: selected.productId,
    productNameEn: selected.productNameEn,
    productNameAr: selected.productNameAr,
  };
}
