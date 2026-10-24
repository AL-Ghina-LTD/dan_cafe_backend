export type MembershipErrorCode =
  | 'MEMBERSHIP_NOT_FOUND'
  | 'MEMBERSHIP_INVALID'
  | 'MEMBERSHIP_VALIDATION_ERROR';

export class MembershipError extends Error {
  readonly code: MembershipErrorCode;
  readonly statusCode: number;

  constructor(code: MembershipErrorCode, statusCode: number, message: string) {
    super(message);
    this.name = 'MembershipError';
    this.code = code;
    this.statusCode = statusCode;
  }
}
