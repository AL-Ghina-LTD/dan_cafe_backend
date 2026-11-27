import type { Request, Response } from 'express';

import { getMobileConfig } from '../../modules/geofence/geofenceConfig.service';
import { sendControllerError } from '../../middleware/error/controllerError';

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

export async function getMobileConfigHandler(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) {
    return;
  }

  try {
    const data = await getMobileConfig(req.tenant!.organizationPrisma);
    res.status(200).json({ success: true, data });
  } catch (error) {
    sendControllerError(error, res, 'getMobileConfig');
  }
}