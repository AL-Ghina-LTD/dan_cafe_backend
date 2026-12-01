export type DanServicesErrorCode =
  | 'VALIDATION_ERROR'
  | 'NOT_FOUND'
  | 'FORBIDDEN'
  | 'INTERNAL_ERROR';

export class DanServicesError extends Error {
  readonly code: DanServicesErrorCode;
  readonly statusCode: number;
  readonly fields?: Record<string, string>;

  constructor(
    code: DanServicesErrorCode,
    statusCode: number,
    message: string,
    fields?: Record<string, string>,
  ) {
    super(message);
    this.name = 'DanServicesError';
    this.code = code;
    this.statusCode = statusCode;
    this.fields = fields;
  }
}
