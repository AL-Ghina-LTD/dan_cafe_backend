export type StaffErrorCode =
  | 'VALIDATION_ERROR'
  | 'STAFF_NOT_FOUND'
  | 'STAFF_EMAIL_ALREADY_EXISTS'
  | 'STAFF_INVALID_ROLE'
  | 'STAFF_BRANCH_NOT_FOUND'
  | 'STAFF_FORBIDDEN'
  | 'INTERNAL_ERROR';

export class StaffError extends Error {
  readonly code: StaffErrorCode;
  readonly statusCode: number;

  constructor(code: StaffErrorCode, statusCode: number, message: string) {
    super(message);
    this.name = 'StaffError';
    this.code = code;
    this.statusCode = statusCode;
  }
}
