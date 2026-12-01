import { normalizePhoneToE164 } from '../auth/phone/normalizePhone';

const ARABIC_INDIC_DIGITS: Record<string, string> = {
  '٠': '0',
  '١': '1',
  '٢': '2',
  '٣': '3',
  '٤': '4',
  '٥': '5',
  '٦': '6',
  '٧': '7',
  '٨': '8',
  '٩': '9',
  '۰': '0',
  '۱': '1',
  '۲': '2',
  '۳': '3',
  '۴': '4',
  '۵': '5',
  '۶': '6',
  '۷': '7',
  '۸': '8',
  '۹': '9',
};

export function replaceArabicIndicDigits(raw: string): string {
  return [...raw].map((ch) => ARABIC_INDIC_DIGITS[ch] ?? ch).join('');
}

/**
 * Accept Saudi mobile forms and store E.164 +9665XXXXXXXX.
 */
export function normalizeSaudiMobileToE164(raw: string, defaultRegion = 'SA'): string | null {
  const converted = replaceArabicIndicDigits(raw).trim();
  if (!converted) return null;

  const e164 = normalizePhoneToE164(converted, defaultRegion);
  if (!e164) return null;

  // National mobile: 5 + 8 digits → +9665XXXXXXXX
  if (!/^\+9665\d{8}$/.test(e164)) {
    return null;
  }
  return e164;
}
