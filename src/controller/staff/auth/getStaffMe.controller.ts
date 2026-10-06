import type { Request, Response } from 'express';

import { requireOrgAccessAuthUserId } from '../../../modules/auth/customer/getMe.service';
import { getStaffMe } from '../../../modules/auth/staff/getStaffMe.service';
import { sendControllerError } from '../../../middleware/error/controllerError';

export async function getStaffAuthMe(req: Request, res: Response): Promise<void> {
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
    const result = await getStaffMe({
      organizationPrisma: req.tenant.organizationPrisma,
      userId,
    });

    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    sendControllerError(error, res, 'getStaffAuthMe');
  }
}
