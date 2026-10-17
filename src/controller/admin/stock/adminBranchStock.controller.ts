import type { Request, Response } from 'express';

import { AuthError } from '../../../modules/auth/errors';
import { listAdminBranchStock } from '../../../modules/stock/listBranchStock.service';
import { setAdminBranchProductStock } from '../../../modules/stock/setBranchProductStock.service';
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

export async function getAdminBranchStock(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) {
    return;
  }
  try {
    const staff = readStaffAuth(req);
    const branchId = req.params.branchId as string;
    const data = await listAdminBranchStock({
      organizationPrisma: req.tenant!.organizationPrisma,
      staff,
      branchIdParam: branchId,
    });
    res.status(200).json({ success: true, data });
  } catch (error) {
    sendControllerError(error, res, 'getAdminBranchStock');
  }
}

export async function putAdminBranchProductStock(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) {
    return;
  }
  try {
    const staff = readStaffAuth(req);
    const branchId = req.params.branchId as string;
    const productId = req.params.productId as string;
    const { quantity } = req.body as { quantity: number };

    const data = await setAdminBranchProductStock({
      organizationPrisma: req.tenant!.organizationPrisma,
      staff,
      branchIdParam: branchId,
      productIdParam: productId,
      quantity,
    });
    res.status(200).json({ success: true, data });
  } catch (error) {
    sendControllerError(error, res, 'putAdminBranchProductStock');
  }
}
