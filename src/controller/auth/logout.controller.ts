import type { Request, Response } from 'express';

import { requireOrgAccessAuthUserId } from '../../modules/auth/customer/getMe.service';
import { logoutCustomerSession } from '../../modules/auth/token/logout.service';
import { sendControllerError } from '../../middleware/error/controllerError';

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
    sendControllerError(error, res, 'postAuthLogout');
  }
}
