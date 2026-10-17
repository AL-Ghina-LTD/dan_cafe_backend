import { OrderError } from './errors';

export const MAX_ORDER_LINES = 30;
export const MAX_LINE_QUANTITY = 20;

export type RawOrderLine = { productId: string; quantity: number };

export function mergeOrderLines(lines: RawOrderLine[]): RawOrderLine[] {
  const merged = new Map<string, number>();
  for (const line of lines) {
    if (!Number.isInteger(line.quantity) || line.quantity < 1 || line.quantity > MAX_LINE_QUANTITY) {
      throw new OrderError(
        'ORDER_INVALID_QUANTITY',
        400,
        `Each item quantity must be an integer from 1 to ${MAX_LINE_QUANTITY}`,
      );
    }
    merged.set(line.productId, (merged.get(line.productId) ?? 0) + line.quantity);
    const totalQty = merged.get(line.productId)!;
    if (totalQty > MAX_LINE_QUANTITY) {
      throw new OrderError(
        'ORDER_INVALID_QUANTITY',
        400,
        `Combined quantity per product cannot exceed ${MAX_LINE_QUANTITY}`,
      );
    }
  }

  const result = [...merged.entries()].map(([productId, quantity]) => ({ productId, quantity }));
  if (result.length === 0) {
    throw new OrderError('ORDER_VALIDATION_ERROR', 400, 'At least one order item is required');
  }
  if (result.length > MAX_ORDER_LINES) {
    throw new OrderError(
      'ORDER_TOO_MANY_ITEMS',
      400,
      `Orders cannot contain more than ${MAX_ORDER_LINES} distinct products`,
    );
  }
  return result;
}
