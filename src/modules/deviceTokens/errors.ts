export type DeviceTokenErrorCode =
  | 'DEVICE_TOKEN_VALIDATION_ERROR'
  | 'DEVICE_TOKEN_REGISTRATION_FORBIDDEN';

export class DeviceTokenError extends Error {
  readonly code: DeviceTokenErrorCode;
  readonly statusCode: number;

  constructor(code: DeviceTokenErrorCode, statusCode: number, message: string) {
    super(message);
    this.name = 'DeviceTokenError';
    this.code = code;
    this.statusCode = statusCode;
  }
}
