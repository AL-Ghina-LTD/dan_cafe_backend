export type FavouriteErrorCode =
  | 'VALIDATION_ERROR'
  | 'PRODUCT_NOT_FOUND'
  | 'PRODUCT_NOT_FAVOURITE'
  | 'INTERNAL_ERROR';

export class FavouriteError extends Error {
  readonly code: FavouriteErrorCode;
  readonly statusCode: number;

  constructor(code: FavouriteErrorCode, statusCode: number, message: string) {
    super(message);
    this.name = 'FavouriteError';
    this.code = code;
    this.statusCode = statusCode;
  }
}