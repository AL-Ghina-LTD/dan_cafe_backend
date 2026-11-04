export type CupRewardErrorCode =
  | 'CUP_REWARD_DISABLED'
  | 'CUP_REWARD_NOT_AVAILABLE'
  | 'CUP_REWARD_BRANCH_NOT_PARTICIPATING'
  | 'CUP_REWARD_EMPTY_CART'
  | 'CUP_REWARD_INVALID_REQUEST'
  | 'CUP_REWARD_CONFLICT';

export class CupRewardError extends Error {
  readonly code: CupRewardErrorCode;
  readonly statusCode: number;

  constructor(code: CupRewardErrorCode, statusCode: number, message: string) {
    super(message);
    this.name = 'CupRewardError';
    this.code = code;
    this.statusCode = statusCode;
  }
}
