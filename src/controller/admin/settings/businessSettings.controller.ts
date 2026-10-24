import type { Request, Response } from 'express';

import { AuthError } from '../../../modules/auth/errors';
import {
  getBusinessSettingsForErp,
  updateBusinessSettingsBatch,
} from '../../../modules/businessConfig/businessConfig.service';
import { listBusinessConfigAudits } from '../../../modules/businessConfig/listBusinessConfigAudits.service';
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

export async function getAdminBusinessSettings(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) {
    return;
  }

  try {
    readStaffAuth(req);
    const data = await getBusinessSettingsForErp(req.tenant!.organizationPrisma);
    res.status(200).json({ success: true, data });
  } catch (error) {
    sendControllerError(error, res, 'getAdminBusinessSettings');
  }
}

export async function putAdminBusinessSettings(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) {
    return;
  }

  try {
    const staff = readStaffAuth(req);
    const body = req.body as { settings: Array<{ key: string; value: unknown }> };
    const data = await updateBusinessSettingsBatch({
      organizationPrisma: req.tenant!.organizationPrisma,
      updatedByUserId: staff.userId,
      settings: body.settings,
    });
    res.status(200).json({ success: true, data });
  } catch (error) {
    sendControllerError(error, res, 'putAdminBusinessSettings');
  }
}

export async function getAdminBusinessSettingsAudits(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) {
    return;
  }

  try {
    readStaffAuth(req);
    const query = req.query as { page?: number; limit?: number; configKey?: string };
    const data = await listBusinessConfigAudits({
      organizationPrisma: req.tenant!.organizationPrisma,
      page: query.page,
      limit: query.limit,
      configKey: query.configKey,
    });
    res.status(200).json({ success: true, data });
  } catch (error) {
    sendControllerError(error, res, 'getAdminBusinessSettingsAudits');
  }
}
