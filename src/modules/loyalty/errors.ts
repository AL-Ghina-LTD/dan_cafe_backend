export type LoyaltyErrorCode =
  | 'LOYALTY_NOT_FOUND'
  | 'LOYALTY_VALIDATION_ERROR'
  | 'LOYALTY_FORBIDDEN'
  | 'LOYALTY_REDEMPTION_DISABLED'
  | 'LOYALTY_INSUFFICIENT_POINTS'
  | 'LOYALTY_INVALID_REDEMPTION_AMOUNT'
  | 'LOYALTY_REDEMPTION_EXCEEDS_ORDER_TOTAL';

export class LoyaltyError extends Error {
  readonly code: LoyaltyErrorCode;
  readonly statusCode: number;

  constructor(code: LoyaltyErrorCode, statusCode: number, message: string) {
    super(message);
    this.name = 'LoyaltyError';
    this.code = code;
    this.statusCode = statusCode;
  }
}
