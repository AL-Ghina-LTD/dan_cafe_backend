export type MenuErrorCode =
  | 'VALIDATION_ERROR'
  | 'CATEGORY_NOT_FOUND'
  | 'CATEGORY_CODE_ALREADY_EXISTS'
  | 'CATEGORY_INVALID_DATA'
  | 'PRODUCT_NOT_FOUND'
  | 'PRODUCT_CODE_ALREADY_EXISTS'
  | 'PRODUCT_INVALID_DATA'
  | 'PRODUCT_CATEGORY_NOT_FOUND'
  | 'BRANCH_PRODUCT_INVALID_DATA'
  | 'BRANCH_PRODUCT_FORBIDDEN'
  | 'INTERNAL_ERROR';

export class MenuError extends Error {
  readonly code: MenuErrorCode;
  readonly statusCode: number;

  constructor(code: MenuErrorCode, statusCode: number, message: string) {
    super(message);
    this.name = 'MenuError';
    this.code = code;
    this.statusCode = statusCode;
  }
}
