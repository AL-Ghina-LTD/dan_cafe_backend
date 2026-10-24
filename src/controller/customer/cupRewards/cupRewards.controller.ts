import type { Request, Response } from 'express';

import { AuthError } from '../../../modules/auth/errors';
import { getCustomerCupRewardSummary } from '../../../modules/cupRewards/getCustomerCupRewardSummary.service';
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

function readCustomerAuth(req: Request): { userId: string } {
  if (!req.customerAuth) {
    throw new AuthError('AUTH_CUSTOMER_ACCESS_DENIED', 403, 'Customer authorization is required');
  }
  return req.customerAuth;
}

export async function getCustomerCupRewards(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) {
    return;
  }

  try {
    const customer = readCustomerAuth(req);
    const data = await getCustomerCupRewardSummary({
      organizationPrisma: req.tenant!.organizationPrisma,
      customerUserId: customer.userId,
    });
    res.status(200).json({ success: true, data });
  } catch (error) {
    sendControllerError(error, res, 'getCustomerCupRewards');
  }
}
