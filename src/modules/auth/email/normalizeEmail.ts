import { AuthError } from '../errors';

export function normalizeEmail(raw: unknown): string {
  if (typeof raw !== 'string') {
    throw new AuthError('VALIDATION_ERROR', 400, 'Email is required');
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    throw new AuthError('VALIDATION_ERROR', 400, 'Email is required');
  }
  if (trimmed.length > 255) {
    throw new AuthError('VALIDATION_ERROR', 400, 'Email is too long');
  }
  return trimmed.toLowerCase();
}

export function readPassword(raw: unknown): string {
  if (typeof raw !== 'string' || raw.length === 0) {
    throw new AuthError('VALIDATION_ERROR', 400, 'Password is required');
  }
  if (raw.length > 512) {
    throw new AuthError('VALIDATION_ERROR', 400, 'Password is too long');
  }
  return raw;
}
