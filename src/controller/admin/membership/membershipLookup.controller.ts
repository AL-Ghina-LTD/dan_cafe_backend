import type { Request, Response } from 'express';

import { lookupMembershipByToken } from '../../../modules/membership/lookupMembershipByToken.service';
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

export async function postAdminMembershipLookup(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) {
    return;
  }

  try {
    const body = req.body as { membershipToken?: unknown };
    const data = await lookupMembershipByToken({
      organizationPrisma: req.tenant!.organizationPrisma,
      membershipTokenRaw: body.membershipToken,
    });
    res.status(200).json({ success: true, data });
  } catch (error) {
    sendControllerError(error, res, 'postAdminMembershipLookup');
  }
}
