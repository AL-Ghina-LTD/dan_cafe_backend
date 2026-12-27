import type { OtpLocale } from '../otp/otpLocale';

export const TAQNYAT_PROVIDER = 'taqnyat';

/** Exact variable name used in `.env` (case-sensitive on Linux). */
export const TAQNYAT_TOKEN_ENV = 'dan_cafe_otp_Service_token';

const DEFAULT_TAQNYAT_SENDER = 'DAN CAFE-AD';

/** Selected real SMS provider, or null when unset or `none`. */
export function getSelectedSmsProvider(): string | null {
  const provider = process.env.SMS_PROVIDER?.trim().toLowerCase();
  return !provider || provider === 'none' ? null : provider;
}

export function getTaqnyatToken(): string | null {
  return process.env[TAQNYAT_TOKEN_ENV]?.trim() || null;
}

/** Must match the approved sender name exactly (Taqnyat is case-sensitive). */
export function getTaqnyatSender(): string {
  return process.env.TAQNYAT_SENDER?.trim() || DEFAULT_TAQNYAT_SENDER;
}

/** Templates registered in the Taqnyat portal, sent by name instead of as message text. */
export interface TaqnyatOtpTemplates {
  names: Record<OtpLocale, string>;
  /** Variable name exactly as registered, without braces. */
  variable: string;
}

/** Off unless explicitly enabled, because Taqnyat rejects templates that are not active. */
export function isTaqnyatTemplateSendingEnabled(): boolean {
  return process.env.TAQNYAT_USE_TEMPLATES?.trim().toLowerCase() === 'true';
}

/** Null when any template setting is missing; there are no defaults, so nothing is guessed. */
export function getTaqnyatOtpTemplates(): TaqnyatOtpTemplates | null {
  const ar = process.env.TAQNYAT_OTP_TEMPLATE_AR?.trim();
  const en = process.env.TAQNYAT_OTP_TEMPLATE_EN?.trim();
  const variable = process.env.TAQNYAT_OTP_TEMPLATE_VARIABLE?.trim();
  return ar && en && variable ? { names: { ar, en }, variable } : null;
}
