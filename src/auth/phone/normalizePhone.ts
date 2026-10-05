import {
  parsePhoneNumberFromString,
  type CountryCode,
  type PhoneNumber,
} from 'libphonenumber-js';

function isAllowedCustomerPhoneType(phone: PhoneNumber): boolean {
  const type = phone.getType();
  if (!type) {
    return true;
  }
  return (
    type === 'MOBILE' ||
    type === 'FIXED_LINE_OR_MOBILE' ||
    type === 'PERSONAL_NUMBER'
  );
}

/**
 * Normalize to E.164 using libphonenumber-js and org-specific default region.
 */
export function normalizePhoneToE164(
  raw: string,
  defaultRegion: string,
): string | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }

  let region = defaultRegion.toUpperCase() as CountryCode;
  let phone = parsePhoneNumberFromString(trimmed, region);
  if (!phone?.isValid()) {
    phone = parsePhoneNumberFromString(trimmed);
  }
  if (!phone?.isValid()) {
    return null;
  }
  if (!isAllowedCustomerPhoneType(phone)) {
    return null;
  }
  return phone.format('E.164');
}
