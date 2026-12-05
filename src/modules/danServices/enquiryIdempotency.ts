import { DanServicesError } from './errors';

export function readDanServiceEnquiryIdempotencyKey(raw: unknown): string | null {
  if (raw === undefined || raw === null || raw === '') return null;
  if (typeof raw !== 'string') {
    throw new DanServicesError('VALIDATION_ERROR', 400, 'Idempotency-Key invalid', {
      idempotencyKey: 'Idempotency-Key must be a string',
    });
  }
  const key = raw.trim();
  if (key.length === 0 || key.length > 128) {
    throw new DanServicesError('VALIDATION_ERROR', 400, 'Idempotency-Key invalid', {
      idempotencyKey: 'Idempotency-Key must be 1–128 characters',
    });
  }
  return key;
}