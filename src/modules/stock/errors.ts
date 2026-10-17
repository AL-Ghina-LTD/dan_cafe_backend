export type StockErrorCode =
  | 'STOCK_VALIDATION_ERROR'
  | 'STOCK_BRANCH_NOT_FOUND'
  | 'STOCK_PRODUCT_NOT_FOUND'
  | 'STOCK_PRODUCT_NOT_OFFERED'
  | 'STOCK_FORBIDDEN'
  | 'STOCK_INVALID_QUANTITY';

export class StockError extends Error {
  readonly code: StockErrorCode;
  readonly statusCode: number;

  constructor(code: StockErrorCode, statusCode: number, message: string) {
    super(message);
    this.name = 'StockError';
    this.code = code;
    this.statusCode = statusCode;
  }
}
