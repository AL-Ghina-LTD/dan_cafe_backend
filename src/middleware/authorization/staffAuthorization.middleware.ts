import type { NextFunction, Request, Response } from 'express';

import { AuthError } from '../../modules/auth/errors';
import { requireOrgAccessAuthUserId } from '../../modules/auth/customer/getMe.service';
import {
  loadStaffAuthorizationContext,
  requireOrganizationAdminRoles,
} from './loadStaffAuthorization';

function handleAuthMiddlewareError(error: unknown, res: Response): void {
  if (error instanceof AuthError) {
    res.status(error.statusCode).json({
      success: false,
      error: error.code,
      message: error.message,
    });
    return;
  }
  console.error('staff authorization middleware failed:', error);
  res.status(500).json({
    success: false,
    error: 'INTERNAL_ERROR',
    message: 'An unexpected error occurred',
  });
}

/** Requires a valid staff session (roles loaded from DB). */
export function requireStaffMiddleware(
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

  void (async () => {
    try {
      const userId = requireOrgAccessAuthUserId(req.orgAccessAuth?.userId);
      const ctx = await loadStaffAuthorizationContext(
        req.tenant!.organizationPrisma,
        userId,
      );
      req.staffAuth = ctx;
      next();
    } catch (error) {
      handleAuthMiddlewareError(error, res);
    }
  })();
}

/** Requires organization ADMIN role (DB-validated via requireStaffMiddleware chain or standalone). */
export function requireOrganizationAdminMiddleware(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  requireStaffMiddleware(req, res, () => {
    try {
      requireOrganizationAdminRoles(req.staffAuth?.roles ?? []);
      next();
    } catch (error) {
      handleAuthMiddlewareError(error, res);
    }
  });
}

/** Requires at least one of the given role keys on the staff session (DB roles). */
export function requireRoleMiddleware(...allowedRoleKeys: string[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    requireStaffMiddleware(req, res, () => {
      try {
        const roles = req.staffAuth?.roles ?? [];
        const allowed = allowedRoleKeys.some((key) => roles.includes(key));
        if (!allowed) {
          throw new AuthError('AUTH_FORBIDDEN', 403, 'You do not have permission for this action');
        }
        next();
      } catch (error) {
        handleAuthMiddlewareError(error, res);
      }
    });
  };
}
