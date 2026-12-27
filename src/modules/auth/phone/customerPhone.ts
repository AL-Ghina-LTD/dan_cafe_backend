import {
  isSupportedCountry,
  parsePhoneNumberFromString,
  type CountryCode,
} from 'libphonenumber-js';

import { AuthConfigurationError } from '../otp/config';
import { normalizePhoneToE164 } from './normalizePhone';

/**
 * Countries allowed to receive customer OTPs (`OTP_ALLOWED_COUNTRIES`, e.g. `SA,PK`).
 * Null means no country restriction. An invalid entry fails closed.
 */
export function getOtpAllowedCountries(): ReadonlySet<CountryCode> | null {
  const entries = (process.env.OTP_ALLOWED_COUNTRIES ?? '')
    .split(',')
    .map((entry) => entry.trim().toUpperCase())
    .filter(Boolean);
  if (entries.length === 0) {
    return null;
  }
  const countries = new Set<CountryCode>();
  for (const entry of entries) {
    if (!isSupportedCountry(entry)) {
      throw new AuthConfigurationError(
        'OTP_ALLOWED_COUNTRIES must be a comma-separated list of ISO country codes',
      );
    }
    countries.add(entry);
  }
  return countries;
}

/**
 * Normalize a customer phone to E.164 and apply the configured country list.
 * International digits without `+` (923359902693) are accepted only when a country
 * list is set, so a mistyped local number cannot resolve to an arbitrary country.
 */
export function normalizeCustomerPhone(raw: string, defaultRegion: string): string | null {
  const allowed = getOtpAllowedCountries();
  let e164 = normalizePhoneToE164(raw, defaultRegion);

  if (!e164 && allowed) {
    const digits = raw.replace(/[\s().-]/g, '');
    if (/^[1-9]\d{7,14}$/.test(digits)) {
      e164 = normalizePhoneToE164(`+${digits}`, defaultRegion);
    }
  }
  if (!e164 || !allowed) {
    return e164;
  }

  const country = parsePhoneNumberFromString(e164)?.country;
  return country && allowed.has(country) ? e164 : null;
}
