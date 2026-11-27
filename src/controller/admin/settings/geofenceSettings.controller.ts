import type { Request, Response } from 'express';

import { AuthError } from '../../../modules/auth/errors';
import {
  getOrganizationGeofenceConfig,
  updateOrganizationGeofenceConfig,
} from '../../../modules/geofence/geofenceConfig.service';
import { sendControllerError } from '../../../middleware/error/controllerError';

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

function readStaffAuth(req: Request): NonNullable<Request['staffAuth']> {
  if (!req.staffAuth) {
    throw new AuthError('AUTH_FORBIDDEN', 403, 'Staff authorization is required');
  }
  return req.staffAuth;
}

export async function getAdminGeofenceSettings(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) {
    return;
  }

  try {
    readStaffAuth(req);
    const data = await getOrganizationGeofenceConfig(req.tenant!.organizationPrisma);
    res.status(200).json({ success: true, data });
  } catch (error) {
    sendControllerError(error, res, 'getAdminGeofenceSettings');
  }
}

export async function putAdminGeofenceSettings(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) {
    return;
  }

  try {
    const staff = readStaffAuth(req);
    const body = req.body as {
      geofenceEnabled: boolean;
      geofenceRadiusMeters: number;
    };
    const data = await updateOrganizationGeofenceConfig({
      organizationPrisma: req.tenant!.organizationPrisma,
      updatedByUserId: staff.userId,
      geofenceEnabled: body.geofenceEnabled,
      geofenceRadiusMeters: body.geofenceRadiusMeters,
    });
    res.status(200).json({ success: true, data });
  } catch (error) {
    sendControllerError(error, res, 'putAdminGeofenceSettings');
  }
}