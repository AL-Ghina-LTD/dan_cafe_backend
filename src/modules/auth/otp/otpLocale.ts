import type { Request } from 'express';

export type OtpLocale = 'ar' | 'en';

export const DEFAULT_OTP_LOCALE: OtpLocale = 'ar';

/** SMS language from `Accept-Language`; Arabic when missing, invalid, or unsupported. */
export function resolveOtpLocale(req: Pick<Request, 'acceptsLanguages'>): OtpLocale {
  // Listing Arabic first makes it win ties, such as a missing header or `*`.
  return req.acceptsLanguages(['ar', 'en']) === 'en' ? 'en' : DEFAULT_OTP_LOCALE;
}
