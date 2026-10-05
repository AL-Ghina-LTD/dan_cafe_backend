import type { Request, Response } from 'express';

import { AuthError } from '../errors';
import { requireOrgAccessAuthUserId } from '../customer/getMe.service';
import { logoutCustomerSession } from './logout.service';

export async function postAuthLogout(req: Request, res: Response): Promise<void> {
  if (!req.tenant) {
    res.status(500).json({
      success: false,
      error: 'AUTH_TENANT_REQUIRED',
      message: 'Tenant context is required',
    });
    return;
  }

  try {
    const userId = requireOrgAccessAuthUserId(req.orgAccessAuth?.userId);
    const result = await logoutCustomerSession({
      organizationPrisma: req.tenant.organizationPrisma,
      authenticatedUserId: userId,
      refreshTokenRaw: req.body?.refreshToken,
    });

    res.status(200).json({
      success: true,
      message: result.alreadyRevoked
        ? 'Session was already logged out'
        : 'Logged out successfully',
      data: { loggedOut: result.loggedOut },
    });
  } catch (error) {
    if (error instanceof AuthError) {
      res.status(error.statusCode).json({
        success: false,
        error: error.code,
        message: error.message,
      });
      return;
    }
    console.error('postAuthLogout failed:', error);
    res.status(500).json({
      success: false,
      error: 'INTERNAL_ERROR',
      message: 'An unexpected error occurred',
    });
  }
}
