import type { Request } from 'express';

const BEARER_PREFIX = 'Bearer ';

export function readBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || typeof header !== 'string') {
    return null;
  }
  const trimmed = header.trim();
  if (!trimmed.startsWith(BEARER_PREFIX)) {
    return null;
  }
  const token = trimmed.slice(BEARER_PREFIX.length).trim();
  return token.length > 0 ? token : null;
}