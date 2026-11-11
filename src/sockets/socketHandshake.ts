import type { Socket } from 'socket.io';

type Handshake = Socket['handshake'];

import { ORGANIZATION_SLUG_HEADER } from '../tenant/constants';

const BEARER_PREFIX = 'Bearer ';

function readHeader(
  headers: Handshake['headers'],
  name: string,
): string | null {
  const raw = headers[name] ?? headers[name.toLowerCase()];
  if (Array.isArray(raw)) {
    return raw[0]?.trim() || null;
  }
  if (typeof raw === 'string' && raw.trim()) {
    return raw.trim();
  }
  return null;
}

function normalizeBearerToken(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }
  if (trimmed.startsWith(BEARER_PREFIX)) {
    const token = trimmed.slice(BEARER_PREFIX.length).trim();
    return token.length > 0 ? token : null;
  }
  return trimmed;
}

/** Reads access token from handshake auth or Authorization header (never logged). */
export function readAccessTokenFromHandshake(handshake: Handshake): string | null {
  const authPayload = handshake.auth;
  if (authPayload && typeof authPayload === 'object') {
    const fromAuth = (authPayload as { token?: unknown }).token;
    if (typeof fromAuth === 'string') {
      const token = normalizeBearerToken(fromAuth);
      if (token) {
        return token;
      }
    }
  }

  const authorization = readHeader(handshake.headers, 'authorization');
  if (authorization) {
    return normalizeBearerToken(authorization);
  }

  return null;
}

export function readOrganizationSlugHint(handshake: Handshake): string | null {
  const authPayload = handshake.auth;
  if (authPayload && typeof authPayload === 'object') {
    const slug = (authPayload as { organizationSlug?: unknown }).organizationSlug;
    if (typeof slug === 'string' && slug.trim()) {
      return slug.trim().toLowerCase();
    }
  }

  const headerSlug = readHeader(handshake.headers, ORGANIZATION_SLUG_HEADER);
  return headerSlug ? headerSlug.toLowerCase() : null;
}
