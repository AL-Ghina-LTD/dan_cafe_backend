import type { OtpLocale } from '../otp/otpLocale';

/**
 * Client-approved wording, also registered with Taqnyat. Do not edit: operators may block
 * messages that differ from the registered text.
 */
export const OTP_MESSAGE_TEMPLATES: Record<OtpLocale, string> = {
  ar: 'رمز التحقق الخاص بك في دان كافيه هو: {OTP}\n\nلا تشارك هذا الرمز مع أي شخص.',
  en: 'Your Dan Cafe verification code is: {OTP}\n\nDo not share this code with anyone.',
};

export function buildOtpMessage(otpCode: string, locale: OtpLocale): string {
  return OTP_MESSAGE_TEMPLATES[locale].replace('{OTP}', otpCode);
}
