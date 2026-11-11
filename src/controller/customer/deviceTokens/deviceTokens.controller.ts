import type { Request, Response } from 'express';

import { AuthError } from '../../../modules/auth/errors';
import {
  parseDeviceLocale,
  parseDevicePlatform,
  parseFcmToken,
  parseInstallationId,
  parseOptionalAppVersion,
} from '../../../modules/deviceTokens/deviceTokenInput';
import { registerCustomerDeviceToken } from '../../../modules/deviceTokens/registerCustomerDeviceToken.service';
import { revokeCustomerDeviceToken } from '../../../modules/deviceTokens/revokeCustomerDeviceToken.service';
import { sendControllerError } from '../../../middleware/error/controllerError';
import type {
  RegisterDeviceTokenBody,
  RevokeDeviceTokenBody,
} from '../../../schema/deviceTokens/deviceToken.schema';

function requireTenant(req: Request, res: Response): boolean {
  if (!req.tenant) {
    res.status(500).json({
      success: false,
      error: 'AUTH_TENANT_REQUIRED',
      message: 'Tenant context is required',
    });
    return false;
  }
  return true;
}

function readCustomerAuth(req: Request): { userId: string } {
  if (!req.customerAuth) {
    throw new AuthError('AUTH_ACCESS_TOKEN_REQUIRED', 401, 'Authentication is required');
  }
  return req.customerAuth;
}

export async function postCustomerDeviceToken(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) {
    return;
  }

  try {
    const customer = readCustomerAuth(req);
    const body = req.body as RegisterDeviceTokenBody;

    const result = await registerCustomerDeviceToken({
      organizationPrisma: req.tenant!.organizationPrisma,
      customerUserId: customer.userId,
      payload: {
        fcmToken: parseFcmToken(body.fcmToken),
        installationId: parseInstallationId(body.installationId),
        platform: parseDevicePlatform(body.platform),
        appVersion: parseOptionalAppVersion(body.appVersion),
        locale: parseDeviceLocale(body.locale),
      },
    });

    res.status(result.created ? 201 : 200).json({
      success: true,
      data: {
        registered: result.registered,
        created: result.created,
        installationId: body.installationId,
        platform: body.platform,
        locale: body.locale,
      },
    });
  } catch (error) {
    sendControllerError(error, res, 'postCustomerDeviceToken');
  }
}

export async function deleteCustomerDeviceToken(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) {
    return;
  }

  try {
    const customer = readCustomerAuth(req);
    const body = req.body as RevokeDeviceTokenBody;

    const result = await revokeCustomerDeviceToken({
      organizationPrisma: req.tenant!.organizationPrisma,
      customerUserId: customer.userId,
      installationIdRaw: body.installationId,
    });

    res.status(200).json({
      success: true,
      data: {
        revoked: result.revoked,
        alreadyRevoked: result.alreadyRevoked,
      },
    });
  } catch (error) {
    sendControllerError(error, res, 'deleteCustomerDeviceToken');
  }
}
