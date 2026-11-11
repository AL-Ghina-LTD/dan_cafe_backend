import assert from 'node:assert/strict';
import { describe, it, beforeEach, afterEach } from 'node:test';

import { AuthError } from '../modules/auth/errors';
import { requireSocketAccessToken } from './socketAuth';

const JWT_SECRET = 'test-org-jwt-secret-min-16-chars';

describe('requireSocketAccessToken', () => {
  const envBackup = { ...process.env };

  beforeEach(() => {
    process.env = { ...envBackup, ORG_JWT_SECRET: JWT_SECRET };
  });

  afterEach(() => {
    process.env = envBackup;
  });

  it('rejects missing token', () => {
    assert.throws(
      () => requireSocketAccessToken(null),
      (error: unknown) => {
        assert.ok(error instanceof AuthError);
        assert.equal(error.code, 'AUTH_ACCESS_TOKEN_REQUIRED');
        return true;
      },
    );
  });
});
