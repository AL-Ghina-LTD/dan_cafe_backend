import type { NextFunction, Request, Response } from 'express';

import { AuthError } from '../../modules/auth/errors';
import { AuthConfigurationError } from '../../modules/auth/otp/config';
import { verifyOrgAccessToken } from '../../modules/auth/jwt/verifyOrgAccessToken';

const BEARER_PREFIX = 'Bearer ';

function readBearerToken(req: Request): string | null {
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

export function orgAccessJwtMiddleware(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  if (!req.tenant) {
    res.status(500).json({
      success: false,
      error: 'AUTH_TENANT_REQUIRED',
      message: 'Tenant context is required',
    });
    return;
  }

  const token = readBearerToken(req);
  if (!token) {
    const header = req.headers.authorization;
    const code =
      header && typeof header === 'string' && header.trim().length > 0
        ? 'AUTH_ACCESS_TOKEN_MALFORMED'
        : 'AUTH_ACCESS_TOKEN_REQUIRED';
    const message =
      code === 'AUTH_ACCESS_TOKEN_MALFORMED'
        ? 'Authorization header must be Bearer token'
        : 'Access token is required';
    res.status(401).json({ success: false, error: code, message });
    return;
  }

  try {
    const verified = verifyOrgAccessToken(token);

    if (
      verified.organizationId !== req.tenant.organizationId ||
      verified.organizationSlug !== req.tenant.organizationSlug
    ) {
      res.status(403).json({
        success: false,
        error: 'AUTH_ACCESS_TENANT_MISMATCH',
        message: 'Access token is not valid for this organization',
      });
      return;
    }

    req.orgAccessAuth = {
      userId: verified.userId,
      organizationId: verified.organizationId,
      organizationSlug: verified.organizationSlug,
      rolesFromJwt: verified.rolesFromJwt,
    };
    next();
  } catch (error) {
    if (error instanceof AuthError) {
      res.status(error.statusCode).json({
        success: false,
        error: error.code,
        message: error.message,
      });
      return;
    }
    if (error instanceof AuthConfigurationError) {
      res.status(500).json({
        success: false,
        error: 'INTERNAL_ERROR',
        message: 'Authentication is not configured correctly',
      });
      return;
    }
    console.error('orgAccessJwtMiddleware failed:', error);
    res.status(500).json({
      success: false,
      error: 'INTERNAL_ERROR',
      message: 'An unexpected error occurred',
    });
  }
}
