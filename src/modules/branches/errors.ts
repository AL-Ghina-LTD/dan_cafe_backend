export type BranchErrorCode =
  | 'VALIDATION_ERROR'
  | 'BRANCH_NOT_FOUND'
  | 'BRANCH_CODE_ALREADY_EXISTS'
  | 'BRANCH_FORBIDDEN'
  | 'BRANCH_INVALID_OPENING_HOURS'
  | 'INTERNAL_ERROR';

export class BranchError extends Error {
  readonly code: BranchErrorCode;
  readonly statusCode: number;

  constructor(code: BranchErrorCode, statusCode: number, message: string) {
    super(message);
    this.name = 'BranchError';
    this.code = code;
    this.statusCode = statusCode;
  }
}
