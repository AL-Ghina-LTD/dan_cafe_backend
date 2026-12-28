export type AuthErrorCode =
  | 'VALIDATION_ERROR'
  | 'AUTH_INVALID_PHONE'
  | 'AUTH_PHONE_MISMATCH'
  | 'AUTH_CHALLENGE_NOT_FOUND'
  | 'AUTH_OTP_EXPIRED'
  | 'AUTH_OTP_ALREADY_USED'
  | 'AUTH_OTP_MAX_ATTEMPTS'
  | 'AUTH_OTP_INVALID'
  | 'AUTH_ACCOUNT_DISABLED'
  | 'AUTH_ACCOUNT_LOCKED'
  | 'AUTH_ACCOUNT_NOT_AVAILABLE'
  | 'AUTH_CUSTOMER_ACCESS_DENIED'
  | 'AUTH_STAFF_ACCESS_DENIED'
  | 'AUTH_INVALID_CREDENTIALS'
  | 'AUTH_FORBIDDEN'
  | 'AUTH_BRANCH_ACCESS_DENIED'
  | 'AUTH_PHONE_ALREADY_REGISTERED'
  | 'AUTH_REFRESH_INVALID'
  | 'AUTH_REFRESH_EXPIRED'
  | 'AUTH_REFRESH_REVOKED'
  | 'AUTH_REFRESH_REUSED'
  | 'AUTH_REFRESH_SESSION_MISMATCH'
  | 'AUTH_ACCESS_TOKEN_REQUIRED'
  | 'AUTH_ACCESS_TOKEN_MALFORMED'
  | 'AUTH_ACCESS_TOKEN_INVALID'
  | 'AUTH_ACCESS_TOKEN_EXPIRED'
  | 'AUTH_ACCESS_TENANT_MISMATCH'
  | 'AUTH_OTP_RESEND_TOO_SOON'
  | 'AUTH_OTP_RATE_LIMITED'
  | 'AUTH_SMS_UNAVAILABLE'
  | 'AUTH_TENANT_REQUIRED'
  | 'DEVELOPER_OTP_NOT_AVAILABLE'
  | 'DEVELOPER_ENTRY_NOT_FOUND'
  | 'DEVELOPER_ENTRY_EXISTS'
  | 'DEVELOPER_PHONE_IN_USE'
  | 'INTERNAL_ERROR';

export class AuthError extends Error {
  readonly code: AuthErrorCode;
  readonly statusCode: number;
  readonly retryAfter?: number;

  constructor(
    code: AuthErrorCode,
    statusCode: number,
    message: string,
    options?: { retryAfter?: number },
  ) {
    super(message);
    this.name = 'AuthError';
    this.code = code;
    this.statusCode = statusCode;
    this.retryAfter = options?.retryAfter;
  }
}
