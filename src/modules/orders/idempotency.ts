import { createHash } from 'node:crypto';

import { OrderError } from './errors';

export type CreateOrderFingerprintInput = {
  branchId: string;
  pickupAt: string;
  items: Array<{ productId: string; quantity: number }>;
  customerNote?: string | null;
  loyaltyPointsToRedeem?: number;
  useCupReward?: boolean;
};

export function buildCreateOrderFingerprint(input: CreateOrderFingerprintInput): string {
  const canonical = {
    branchId: input.branchId,
    pickupAt: input.pickupAt,
    customerNote: input.customerNote ?? null,
    loyaltyPointsToRedeem: input.loyaltyPointsToRedeem ?? 0,
    useCupReward: input.useCupReward ?? false,
    items: [...input.items]
      .map((line) => ({ productId: line.productId, quantity: line.quantity }))
      .sort((a, b) => a.productId.localeCompare(b.productId)),
  };
  return createHash('sha256').update(JSON.stringify(canonical)).digest('hex');
}

export function readIdempotencyKeyHeader(raw: unknown): string {
  if (typeof raw !== 'string') {
    throw new OrderError(
      'ORDER_IDEMPOTENCY_KEY_REQUIRED',
      400,
      'Idempotency-Key header is required',
    );
  }
  const key = raw.trim();
  if (key.length === 0 || key.length > 128) {
    throw new OrderError(
      'ORDER_IDEMPOTENCY_KEY_REQUIRED',
      400,
      'Idempotency-Key must be between 1 and 128 characters',
    );
  }
  return key;
}
