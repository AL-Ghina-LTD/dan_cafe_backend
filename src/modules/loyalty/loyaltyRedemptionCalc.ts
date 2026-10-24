import { LoyaltyError } from './errors';
import type { LoyaltyRedemptionConfig } from './loyaltyRedemptionConfig';

export function discountMinorForRedemptionPoints(
  points: number,
  config: Pick<LoyaltyRedemptionConfig, 'pointsPerBlock' | 'valueMinorPerBlock'>,
): number {
  if (points <= 0) {
    return 0;
  }
  const blocks = points / config.pointsPerBlock;
  return blocks * config.valueMinorPerBlock;
}

export function maxRedeemablePoints(input: {
  pointsBalance: number;
  orderSubtotalMinor: number;
  config: Pick<LoyaltyRedemptionConfig, 'pointsPerBlock' | 'valueMinorPerBlock'>;
}): number {
  if (input.pointsBalance <= 0 || input.orderSubtotalMinor <= 0) {
    return 0;
  }
  const blocksFromBalance = Math.floor(input.pointsBalance / input.config.pointsPerBlock);
  const blocksFromOrder = Math.floor(
    input.orderSubtotalMinor / input.config.valueMinorPerBlock,
  );
  const blocks = Math.min(blocksFromBalance, blocksFromOrder);
  if (blocks <= 0) {
    return 0;
  }
  return blocks * input.config.pointsPerBlock;
}

export function validateRedemptionPoints(input: {
  loyaltyPointsToRedeem: number;
  pointsBalance: number;
  orderSubtotalMinor: number;
  config: LoyaltyRedemptionConfig;
}): { pointsRedeemed: number; discountMinor: number } {
  const points = input.loyaltyPointsToRedeem;

  if (!Number.isInteger(points) || points < 0) {
    throw new LoyaltyError(
      'LOYALTY_INVALID_REDEMPTION_AMOUNT',
      400,
      'loyaltyPointsToRedeem must be a non-negative integer',
    );
  }

  if (points === 0) {
    return { pointsRedeemed: 0, discountMinor: 0 };
  }

  if (!input.config.enabled) {
    throw new LoyaltyError(
      'LOYALTY_REDEMPTION_DISABLED',
      400,
      'Loyalty point redemption is not enabled',
    );
  }

  if (points % input.config.pointsPerBlock !== 0) {
    throw new LoyaltyError(
      'LOYALTY_INVALID_REDEMPTION_AMOUNT',
      400,
      'Redemption amount must be a whole number of point blocks',
    );
  }

  const maxPoints = maxRedeemablePoints({
    pointsBalance: input.pointsBalance,
    orderSubtotalMinor: input.orderSubtotalMinor,
    config: input.config,
  });

  if (points > maxPoints) {
    if (points > input.pointsBalance) {
      throw new LoyaltyError(
        'LOYALTY_INSUFFICIENT_POINTS',
        400,
        'Insufficient loyalty points for this redemption',
      );
    }
    throw new LoyaltyError(
      'LOYALTY_REDEMPTION_EXCEEDS_ORDER_TOTAL',
      400,
      'Redemption amount exceeds the maximum allowed for this order',
    );
  }

  const discountMinor = discountMinorForRedemptionPoints(points, input.config);
  if (discountMinor <= 0 || discountMinor > input.orderSubtotalMinor) {
    throw new LoyaltyError(
      'LOYALTY_REDEMPTION_EXCEEDS_ORDER_TOTAL',
      400,
      'Redemption discount exceeds order total',
    );
  }

  return { pointsRedeemed: points, discountMinor };
}
