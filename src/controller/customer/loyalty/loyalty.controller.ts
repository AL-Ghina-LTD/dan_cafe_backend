import type { Request, Response } from 'express';

import { getCustomerLoyaltySummary } from '../../../modules/loyalty/getCustomerLoyaltySummary.service';
import { listCustomerLoyaltyTransactions } from '../../../modules/loyalty/listCustomerLoyaltyTransactions.service';
import { sendControllerError } from '../../../middleware/error/controllerError';

function requireCustomer(req: Request, res: Response): string | null {
  if (!req.tenant) {
    res.status(500).json({
      success: false,
      error: 'AUTH_TENANT_REQUIRED',
      message: 'Tenant context is required',
    });
    return null;
  }
  if (!req.customerAuth?.userId) {
    res.status(401).json({
      success: false,
      error: 'AUTH_UNAUTHORIZED',
      message: 'Authentication is required',
    });
    return null;
  }
  return req.customerAuth.userId;
}

export async function getCustomerLoyalty(req: Request, res: Response): Promise<void> {
  const userId = requireCustomer(req, res);
  if (!userId) {
    return;
  }

  try {
    const data = await getCustomerLoyaltySummary({
      organizationPrisma: req.tenant!.organizationPrisma,
      customerUserId: userId,
    });
    res.status(200).json({ success: true, data });
  } catch (error) {
    sendControllerError(error, res, 'getCustomerLoyalty');
  }
}

export async function getCustomerLoyaltyTransactions(
  req: Request,
  res: Response,
): Promise<void> {
  const userId = requireCustomer(req, res);
  if (!userId) {
    return;
  }

  try {
    const query = req.query as { page?: number; limit?: number };
    const data = await listCustomerLoyaltyTransactions({
      organizationPrisma: req.tenant!.organizationPrisma,
      customerUserId: userId,
      page: query.page,
      limit: query.limit,
    });
    res.status(200).json({ success: true, data });
  } catch (error) {
    sendControllerError(error, res, 'getCustomerLoyaltyTransactions');
  }
}
