import jwt from 'jsonwebtoken';

import { AuthError } from '../errors';
import {
  getOrgJwtAudience,
  getOrgJwtIssuer,
  getOrgJwtSecret,
} from './orgJwt.config';

export interface VerifiedOrgAccessToken {
  userId: string;
  organizationId: string;
  organizationSlug: string;
  rolesFromJwt: string[];
}

function readStringClaim(payload: jwt.JwtPayload, key: string): string | null {
  const value = payload[key];
  return typeof value === 'string' && value.length > 0 ? value : null;
}

function readRolesClaim(payload: jwt.JwtPayload): string[] {
  const roles = payload.roles;
  if (!Array.isArray(roles)) {
    return [];
  }
  return roles.filter((role): role is string => typeof role === 'string');
}

export function verifyOrgAccessToken(token: string): VerifiedOrgAccessToken {
  let payload: jwt.JwtPayload;
  try {
    payload = jwt.verify(token, getOrgJwtSecret(), {
      issuer: getOrgJwtIssuer(),
      audience: getOrgJwtAudience(),
    }) as jwt.JwtPayload;
  } catch (error) {
    if (error instanceof jwt.TokenExpiredError) {
      throw new AuthError(
        'AUTH_ACCESS_TOKEN_EXPIRED',
        401,
        'Access token has expired',
      );
    }
    throw new AuthError(
      'AUTH_ACCESS_TOKEN_INVALID',
      401,
      'Access token is invalid',
    );
  }

  const userId = payload.sub;
  const organizationId = readStringClaim(payload, 'organizationId');
  const organizationSlug = readStringClaim(payload, 'organizationSlug');

  if (!userId || !organizationId || !organizationSlug) {
    throw new AuthError(
      'AUTH_ACCESS_TOKEN_INVALID',
      401,
      'Access token is invalid',
    );
  }

  return {
    userId,
    organizationId,
    organizationSlug,
    rolesFromJwt: readRolesClaim(payload),
  };
}
