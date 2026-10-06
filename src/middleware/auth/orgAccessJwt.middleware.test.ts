import assert from 'node:assert/strict';
import { describe, it, beforeEach, afterEach } from 'node:test';

import type { Request, Response } from 'express';

import { signOrgAccessToken } from '../../modules/auth/jwt/signOrgAccessToken';
import { orgAccessJwtMiddleware } from './orgAccessJwt.middleware';

const JWT_SECRET = 'test-org-jwt-secret-min-16-chars';

function createMockRes(): Response & { statusCode?: number; body?: unknown } {
  const res = {
    statusCode: undefined as number | undefined,
    body: undefined as unknown,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(payload: unknown) {
      this.body = payload;
      return this;
    },
  } as Response & { statusCode?: number; body?: unknown };
  return res;
}

describe('orgAccessJwtMiddleware', () => {
  const envBackup = { ...process.env };

  beforeEach(() => {
    process.env = { ...envBackup };
    process.env.ORG_JWT_SECRET = JWT_SECRET;
  });

  afterEach(() => {
    process.env = envBackup;
  });

  it('returns AUTH_ACCESS_TOKEN_REQUIRED when Authorization is missing', () => {
    const req = { headers: {}, tenant: { organizationId: 'org', organizationSlug: 'dan-cafe' } } as Request;
    const res = createMockRes();
    let nextCalled = false;
    orgAccessJwtMiddleware(req, res, () => {
      nextCalled = true;
    });
    assert.equal(nextCalled, false);
    assert.equal(res.statusCode, 401);
    assert.equal((res.body as { error: string }).error, 'AUTH_ACCESS_TOKEN_REQUIRED');
  });

  it('returns AUTH_ACCESS_TENANT_MISMATCH for wrong organization', () => {
    const { accessToken } = signOrgAccessToken({
      userId: 'user-uuid',
      organizationId: 'other-org',
      organizationSlug: 'other',
      roles: ['CUSTOMER'],
    });
    const req = {
      headers: { authorization: `Bearer ${accessToken}` },
      tenant: { organizationId: 'org-uuid', organizationSlug: 'dan-cafe' },
    } as Request;
    const res = createMockRes();
    orgAccessJwtMiddleware(req, res, () => {});
    assert.equal(res.statusCode, 403);
    assert.equal((res.body as { error: string }).error, 'AUTH_ACCESS_TENANT_MISMATCH');
  });

  it('attaches orgAccessAuth and calls next for valid token', () => {
    const { accessToken } = signOrgAccessToken({
      userId: 'user-uuid',
      organizationId: 'org-uuid',
      organizationSlug: 'dan-cafe',
      roles: ['CUSTOMER'],
    });
    const req = {
      headers: { authorization: `Bearer ${accessToken}` },
      tenant: { organizationId: 'org-uuid', organizationSlug: 'dan-cafe' },
    } as Request;
    const res = createMockRes();
    let nextCalled = false;
    orgAccessJwtMiddleware(req, res, () => {
      nextCalled = true;
    });
    assert.equal(nextCalled, true);
    assert.equal(req.orgAccessAuth?.userId, 'user-uuid');
  });
});
