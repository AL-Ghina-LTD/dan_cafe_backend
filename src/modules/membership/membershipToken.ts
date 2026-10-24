import { createHash, randomBytes } from 'node:crypto';

import { MembershipError } from './errors';

/** Canonical V1 prefix — Flutter and ERP must encode/decode this exact string from the API. */
export const MEMBERSHIP_TOKEN_PREFIX = 'DC1.';

const TOKEN_BODY_RE = /^[A-Za-z0-9_-]{22}$/;

function toBase64Url(buffer: Buffer): string {
  return buffer
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

/** 128-bit random opaque token with version prefix (backend-only generation). */
export function generateMembershipToken(): string {
  const body = toBase64Url(randomBytes(16));
  return `${MEMBERSHIP_TOKEN_PREFIX}${body}`;
}

export function hashMembershipToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

export function normalizeMembershipToken(raw: unknown): string {
  if (typeof raw !== 'string') {
    throw new MembershipError('MEMBERSHIP_INVALID', 400, 'Membership token is required');
  }
  const token = raw.trim();
  if (!token.startsWith(MEMBERSHIP_TOKEN_PREFIX)) {
    throw new MembershipError('MEMBERSHIP_INVALID', 400, 'Membership token format is invalid');
  }
  const body = token.slice(MEMBERSHIP_TOKEN_PREFIX.length);
  if (!TOKEN_BODY_RE.test(body)) {
    throw new MembershipError('MEMBERSHIP_INVALID', 400, 'Membership token format is invalid');
  }
  return token;
}

export function assertTokenDoesNotExposePii(token: string, user: {
  id: string;
  phoneE164: string | null;
  email: string | null;
}): void {
  if (token.includes(user.id)) {
    throw new Error('membership token must not contain customer id');
  }
  if (user.phoneE164 && token.includes(user.phoneE164.replace(/\D/g, ''))) {
    throw new Error('membership token must not contain phone');
  }
  if (user.email && token.toLowerCase().includes(user.email.toLowerCase())) {
    throw new Error('membership token must not contain email');
  }
}
