export interface SendOtpParams {
  phoneE164: string;
  organizationSlug: string;
  locale?: string;
}

export interface SendOtpResult {
  providerMessageId?: string;
}

export interface SmsProvider {
  sendOtp(params: SendOtpParams): Promise<SendOtpResult>;
}

export class SmsProviderUnavailableError extends Error {
  constructor(message = 'SMS provider is not configured') {
    super(message);
    this.name = 'SmsProviderUnavailableError';
  }
}
