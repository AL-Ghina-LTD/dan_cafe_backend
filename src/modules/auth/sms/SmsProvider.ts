import type { OtpLocale } from '../otp/otpLocale';

export interface SendOtpParams {
  phoneE164: string;
  /** Plaintext OTP to deliver. Never log this value. */
  otpCode: string;
  organizationSlug: string;
  locale: OtpLocale;
}

export interface SendOtpResult {
  providerMessageId?: string;
}

export interface SmsProvider {
  sendOtp(params: SendOtpParams): Promise<SendOtpResult>;
}

export type SmsFailureReason =
  | 'NOT_CONFIGURED'
  | 'INVALID_TOKEN'
  | 'INSUFFICIENT_BALANCE'
  | 'SENDER_NOT_AUTHORIZED'
  | 'RECIPIENT_REJECTED'
  | 'TEMPLATE_REJECTED'
  | 'COUNTRY_NOT_ENABLED'
  | 'ACCESS_RESTRICTED'
  | 'TIMEOUT'
  | 'NETWORK_ERROR'
  | 'PROVIDER_ERROR';

/** Diagnostic fields that are safe to log (no OTP, token, or full phone number). */
export interface SmsFailureDetails {
  reason: SmsFailureReason;
  httpStatus?: number;
  providerCode?: number;
  providerMessage?: string;
}

export class SmsProviderUnavailableError extends Error {
  readonly details: SmsFailureDetails;

  constructor(
    message = 'SMS provider is not configured',
    details: SmsFailureDetails = { reason: 'NOT_CONFIGURED' },
  ) {
    super(message);
    this.name = 'SmsProviderUnavailableError';
    this.details = details;
  }
}
