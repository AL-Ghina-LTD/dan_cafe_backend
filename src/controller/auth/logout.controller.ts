import type { Request, Response } from 'express';

import { requireOrgAccessAuthUserId } from '../../modules/auth/customer/getMe.service';
import { AuthError } from '../../modules/auth/errors';
import { revokeCustomerDeviceToken } from '../../modules/deviceTokens/revokeCustomerDeviceToken.service';
import { logoutCustomerSession } from '../../modules/auth/token/logout.service';
import { sendControllerError } from '../../middleware/error/controllerError';
import type { AuthLogoutBody } from '../../schema/auth/logout.schema';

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
    const body = req.body as AuthLogoutBody;
    const result = await logoutCustomerSession({
      organizationPrisma: req.tenant.organizationPrisma,
      authenticatedUserId: userId,
      refreshTokenRaw: body.refreshToken,
    });

    if (body.installationId?.trim()) {
      try {
        await revokeCustomerDeviceToken({
          organizationPrisma: req.tenant.organizationPrisma,
          customerUserId: userId,
          installationIdRaw: body.installationId,
        });
      } catch (deviceError) {
        if (
          deviceError instanceof AuthError &&
          deviceError.code === 'AUTH_CUSTOMER_ACCESS_DENIED'
        ) {
          // Staff ERP logout may include refresh only — skip FCM revoke for non-customers.
        } else {
          sendControllerError(deviceError, res, 'postAuthLogout.deviceToken');
          return;
        }
      }
    }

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
