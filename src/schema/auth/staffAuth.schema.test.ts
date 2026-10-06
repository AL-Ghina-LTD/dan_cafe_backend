import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { AuthError } from '../../modules/auth/errors';
import { validateWithDomain } from '../../middleware/validation/joiDomainError';
import { staffLoginBodySchema } from './staffAuth.schema';

describe('staffLoginBodySchema', () => {
  it('rejects missing email', () => {
    assert.throws(
      () => validateWithDomain('auth', staffLoginBodySchema, { password: 'secret' }),
      (error: unknown) =>
        error instanceof AuthError &&
        error.code === 'VALIDATION_ERROR' &&
        error.message === 'Email is required',
    );
  });

  it('rejects empty email', () => {
    assert.throws(
      () => validateWithDomain('auth', staffLoginBodySchema, { email: '   ', password: 'secret' }),
      (error: unknown) =>
        error instanceof AuthError && error.message === 'Email is required',
    );
  });

  it('rejects missing password', () => {
    assert.throws(
      () => validateWithDomain('auth', staffLoginBodySchema, { email: 'a@b.com' }),
      (error: unknown) =>
        error instanceof AuthError &&
        error.code === 'VALIDATION_ERROR' &&
        error.message === 'Password is required',
    );
  });

  it('normalizes email to lowercase trimmed', () => {
    const value = validateWithDomain('auth', staffLoginBodySchema, {
      email: '  Manager@Example.COM ',
      password: 'SecurePass123!',
    });
    assert.equal(value.email, 'manager@example.com');
    assert.equal(value.password, 'SecurePass123!');
  });
});
