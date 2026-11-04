import { createHash, randomBytes } from 'node:crypto';

import { OrderError } from '../errors';

/** Pickup QR V1 prefix — distinct from membership `DC1.` tokens. */
export const PICKUP_QR_TOKEN_PREFIX = 'DCQ1.';

const TOKEN_BODY_RE = /^[A-Za-z0-9_-]{22}$/;

function toBase64Url(buffer: Buffer): string {
  return buffer
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

export function generatePickupQrToken(): string {
  const body = toBase64Url(randomBytes(16));
  return `${PICKUP_QR_TOKEN_PREFIX}${body}`;
}

export function hashPickupQrToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

export function normalizePickupQrToken(raw: unknown): string {
  if (typeof raw !== 'string') {
    throw new OrderError('ORDER_PICKUP_QR_INVALID', 400, 'Pickup QR code is invalid');
  }
  const token = raw.trim();
  if (!token.startsWith(PICKUP_QR_TOKEN_PREFIX)) {
    throw new OrderError('ORDER_PICKUP_QR_INVALID', 400, 'Pickup QR code is invalid');
  }
  const body = token.slice(PICKUP_QR_TOKEN_PREFIX.length);
  if (!TOKEN_BODY_RE.test(body)) {
    throw new OrderError('ORDER_PICKUP_QR_INVALID', 400, 'Pickup QR code is invalid');
  }
  return token;
}

export function createPickupQrTokenPair(): { token: string; tokenHash: string } {
  const token = generatePickupQrToken();
  return { token, tokenHash: hashPickupQrToken(token) };
}
