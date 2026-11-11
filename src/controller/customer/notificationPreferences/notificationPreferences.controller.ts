import type { Request, Response } from 'express';

import { AuthError } from '../../../modules/auth/errors';
import {
  getCustomerNotificationPreferences,
  updateCustomerNotificationPreferences,
} from '../../../modules/notifications/notificationPreferences.service';
import { sendControllerError } from '../../../middleware/error/controllerError';
import type { PatchNotificationPreferencesBody } from '../../../schema/notificationPreferences/notificationPreferences.schema';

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

export async function getMyNotificationPreferences(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) {
    return;
  }

  try {
    const customer = readCustomerAuth(req);
    const data = await getCustomerNotificationPreferences(
      req.tenant!.organizationPrisma,
      customer.userId,
    );

    res.status(200).json({ success: true, data });
  } catch (error) {
    sendControllerError(error, res, 'getMyNotificationPreferences');
  }
}

export async function patchMyNotificationPreferences(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) {
    return;
  }

  try {
    const customer = readCustomerAuth(req);
    const body = req.body as PatchNotificationPreferencesBody;

    const data = await updateCustomerNotificationPreferences({
      organizationPrisma: req.tenant!.organizationPrisma,
      customerUserId: customer.userId,
      patch: body,
    });

    res.status(200).json({ success: true, data });
  } catch (error) {
    sendControllerError(error, res, 'patchMyNotificationPreferences');
  }
}
