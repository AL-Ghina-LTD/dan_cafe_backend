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

/** Developer OTP entries may use these countries, whatever `OTP_ALLOWED_COUNTRIES` says. */
const DEVELOPER_COUNTRIES: ReadonlySet<CountryCode> = new Set<CountryCode>(['SA', 'PK']);

/**
 * Normalize to E.164 and apply a country list. International digits without `+`
 * (923359902693) are accepted only with a list, so a mistyped local number cannot
 * resolve to an arbitrary country.
 */
function normalizeForCountries(
  raw: string,
  defaultRegion: string,
  allowed: ReadonlySet<CountryCode> | null,
): string | null {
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

/** A phone that may receive a real SMS. Pakistani numbers never can: they need a Developer OTP entry. */
export function normalizeCustomerPhone(raw: string, defaultRegion: string): string | null {
  const e164 = normalizeForCountries(raw, defaultRegion, getOtpAllowedCountries());
  return e164?.startsWith('+92') ? null : e164;
}

/** A Saudi or Pakistani phone, used to look up Developer OTP entries. Not proof of access. */
export function normalizeDeveloperPhone(raw: string, defaultRegion = 'SA'): string | null {
  return normalizeForCountries(raw, defaultRegion, DEVELOPER_COUNTRIES);
}
