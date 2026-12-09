import type { NextFunction, Request, Response } from 'express';

import { AuthError } from '../../modules/auth/errors';
import { AuthConfigurationError } from '../../modules/auth/otp/config';
import { verifyOrgAccessToken } from '../../modules/auth/jwt/verifyOrgAccessToken';
import { readBearerToken } from './readBearerToken';

/** Validates Bearer JWT when present; continues as guest when header is absent. */
export function optionalOrgAccessJwtMiddleware(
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
    next();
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
    console.error('optionalOrgAccessJwtMiddleware failed:', error);
    res.status(500).json({
      success: false,
      error: 'INTERNAL_ERROR',
      message: 'An unexpected error occurred',
    });
  }
}