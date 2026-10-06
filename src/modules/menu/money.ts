import { MenuError } from './errors';

/** Parses API money input into a fixed 2-decimal string for Decimal(10,2) columns. */
export function parseMoneyString(raw: unknown, field = 'price'): string {
  let text: string;
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw)) {
      throw new MenuError('PRODUCT_INVALID_DATA', 400, `${field} must be a valid number`);
    }
    text = raw.toFixed(2);
  } else if (typeof raw === 'string') {
    text = raw.trim();
  } else {
    throw new MenuError('PRODUCT_INVALID_DATA', 400, `${field} is required`);
  }

  if (!/^\d+(\.\d{1,2})?$/.test(text)) {
    throw new MenuError(
      'PRODUCT_INVALID_DATA',
      400,
      `${field} must be a non-negative decimal with up to 2 fraction digits`,
    );
  }

  const [whole, frac = ''] = text.split('.');
  const normalized = `${whole}.${(frac + '00').slice(0, 2)}`;
  if (Number(normalized) < 0) {
    throw new MenuError('PRODUCT_INVALID_DATA', 400, `${field} must be greater than or equal to 0`);
  }
  return normalized;
}

export function formatMoneyValue(value: { toFixed(n: number): string }): string {
  return value.toFixed(2);
}
