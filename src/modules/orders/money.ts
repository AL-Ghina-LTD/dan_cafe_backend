import { formatMoneyValue, parseMoneyString } from '../menu/money';

/** Converts authoritative catalog Decimal(10,2) to integer minor units (halalas). */
export function decimalPriceToMinorUnits(price: { toFixed(n: number): string }): number {
  const normalized = parseMoneyString(formatMoneyValue(price), 'price');
  const [whole, frac = '00'] = normalized.split('.');
  const minor = Number(whole) * 100 + Number(frac.padEnd(2, '0').slice(0, 2));
  if (!Number.isSafeInteger(minor) || minor < 0) {
    throw new Error('Invalid price minor conversion');
  }
  return minor;
}

export function minorUnitsToMoneyString(minor: number): string {
  if (!Number.isSafeInteger(minor) || minor < 0) {
    throw new Error('Invalid minor amount');
  }
  const whole = Math.floor(minor / 100);
  const frac = String(minor % 100).padStart(2, '0');
  return `${whole}.${frac}`;
}
