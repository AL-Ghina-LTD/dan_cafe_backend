export type BusinessConfigErrorCode =
  | 'BUSINESS_CONFIG_VALIDATION_ERROR'
  | 'BUSINESS_CONFIG_UNKNOWN_KEY'
  | 'BUSINESS_CONFIG_FORBIDDEN'
  | 'BUSINESS_CONFIG_INVALID_VALUE';

export class BusinessConfigError extends Error {
  readonly code: BusinessConfigErrorCode;
  readonly statusCode: number;

  constructor(code: BusinessConfigErrorCode, statusCode: number, message: string) {
    super(message);
    this.name = 'BusinessConfigError';
    this.code = code;
    this.statusCode = statusCode;
  }
}
