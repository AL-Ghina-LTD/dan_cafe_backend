import assert from 'node:assert/strict';
import { describe, it, beforeEach, afterEach } from 'node:test';

import jwt from 'jsonwebtoken';

import { AuthError } from '../errors';
import { getOrgJwtAudience, getOrgJwtIssuer } from './orgJwt.config';
import { signOrgAccessToken } from './signOrgAccessToken';
import { verifyOrgAccessToken } from './verifyOrgAccessToken';

const JWT_SECRET = 'test-org-jwt-secret-min-16-chars';

describe('verifyOrgAccessToken', () => {
  const envBackup = { ...process.env };

  beforeEach(() => {
    process.env = { ...envBackup };
    process.env.ORG_JWT_SECRET = JWT_SECRET;
  });

  afterEach(() => {
    process.env = envBackup;
  });

  it('verifies a valid organization access token', () => {
    const { accessToken } = signOrgAccessToken({
      userId: 'user-uuid',
      organizationId: 'org-uuid',
      organizationSlug: 'dan-cafe',
      roles: ['CUSTOMER'],
    });
    const verified = verifyOrgAccessToken(accessToken);
    assert.equal(verified.userId, 'user-uuid');
    assert.equal(verified.organizationId, 'org-uuid');
    assert.equal(verified.organizationSlug, 'dan-cafe');
    assert.deepEqual(verified.rolesFromJwt, ['CUSTOMER']);
  });

  it('rejects expired token with AUTH_ACCESS_TOKEN_EXPIRED', () => {
    const expired = jwt.sign(
      {
        organizationId: 'org-uuid',
        organizationSlug: 'dan-cafe',
        roles: ['CUSTOMER'],
      },
      JWT_SECRET,
      {
        subject: 'user-uuid',
        issuer: getOrgJwtIssuer(),
        audience: getOrgJwtAudience(),
        expiresIn: -10,
      },
    );
    assert.throws(
      () => verifyOrgAccessToken(expired),
      (error: unknown) => {
        assert.ok(error instanceof AuthError);
        assert.equal(error.code, 'AUTH_ACCESS_TOKEN_EXPIRED');
        return true;
      },
    );
  });

  it('rejects invalid signature', () => {
    const { accessToken } = signOrgAccessToken({
      userId: 'user-uuid',
      organizationId: 'org-uuid',
      organizationSlug: 'dan-cafe',
      roles: ['CUSTOMER'],
    });
    const tampered = `${accessToken}x`;
    assert.throws(
      () => verifyOrgAccessToken(tampered),
      (error: unknown) => {
        assert.ok(error instanceof AuthError);
        assert.equal(error.code, 'AUTH_ACCESS_TOKEN_INVALID');
        return true;
      },
    );
  });
});
