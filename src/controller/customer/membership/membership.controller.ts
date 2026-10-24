import type { Request, Response } from 'express';

import { getCustomerMembershipForUser } from '../../../modules/membership/getCustomerMembership.service';
import { sendControllerError } from '../../../middleware/error/controllerError';

export async function getCustomerMembership(req: Request, res: Response): Promise<void> {
  if (!req.tenant) {
    res.status(500).json({
      success: false,
      error: 'AUTH_TENANT_REQUIRED',
      message: 'Tenant context is required',
    });
    return;
  }

  if (!req.customerAuth?.userId) {
    res.status(401).json({
      success: false,
      error: 'AUTH_UNAUTHORIZED',
      message: 'Authentication is required',
    });
    return;
  }

  try {
    const data = await getCustomerMembershipForUser({
      organizationPrisma: req.tenant.organizationPrisma,
      customerUserId: req.customerAuth.userId,
    });
    res.status(200).json({ success: true, data });
  } catch (error) {
    sendControllerError(error, res, 'getCustomerMembership');
  }
}
