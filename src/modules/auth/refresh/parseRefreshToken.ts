import { AuthError } from '../errors';

const MAX_REFRESH_TOKEN_LENGTH = 512;

export function parseRefreshTokenRaw(raw: unknown): string {
  if (typeof raw !== 'string' || !raw.trim()) {
    throw new AuthError('VALIDATION_ERROR', 400, 'refreshToken is required');
  }
  const token = raw.trim();
  if (token.length > MAX_REFRESH_TOKEN_LENGTH) {
    throw new AuthError('VALIDATION_ERROR', 400, 'refreshToken is invalid');
  }
  return token;
}
