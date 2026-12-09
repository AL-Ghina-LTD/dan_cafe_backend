import type { NextFunction, Request, Response } from 'express';

import { requireOrgAccessAuthUserId } from '../../modules/auth/customer/getMe.service';
import { AuthError } from '../../modules/auth/errors';
import { assertCustomerSessionUser } from '../../modules/auth/session/assertCustomerSessionUser';

/**
 * When org access JWT is present, validates a customer session and sets customerAuth.
 * When absent, continues without customerAuth (guest menu).
 */
export function optionalCustomerMiddleware(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  if (!req.orgAccessAuth?.userId) {
    next();
    return;
  }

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
      if (error instanceof AuthError) {
        res.status(error.statusCode).json({
          success: false,
          error: error.code,
          message: error.message,
        });
        return;
      }
      console.error('optionalCustomerMiddleware failed:', error);
      res.status(500).json({
        success: false,
        error: 'INTERNAL_ERROR',
        message: 'An unexpected error occurred',
      });
    }
  })();
}