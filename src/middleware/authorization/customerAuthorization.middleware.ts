import type { NextFunction, Request, Response } from 'express';

import { requireOrgAccessAuthUserId } from '../../modules/auth/customer/getMe.service';
import { AuthError } from '../../modules/auth/errors';
import { assertCustomerSessionUser } from '../../modules/auth/session/assertCustomerSessionUser';

function handleError(error: unknown, res: Response): void {
  if (error instanceof AuthError) {
    res.status(error.statusCode).json({
      success: false,
      error: error.code,
      message: error.message,
    });
    return;
  }
  console.error('customer authorization middleware failed:', error);
  res.status(500).json({
    success: false,
    error: 'INTERNAL_ERROR',
    message: 'An unexpected error occurred',
  });
}

/** Requires a valid customer session (roles loaded from DB). */
export function requireCustomerMiddleware(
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
      await req.tenant!.organizationPrisma.$transaction(async (tx) =>
        assertCustomerSessionUser(tx, userId, new Date()),
      );
      req.customerAuth = { userId };
      next();
    } catch (error) {
      handleError(error, res);
    }
  })();
}
