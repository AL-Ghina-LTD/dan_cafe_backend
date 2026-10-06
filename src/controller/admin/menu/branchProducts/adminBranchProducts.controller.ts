import type { Request, Response } from 'express';

import { AuthError } from '../../../../modules/auth/errors';
import { listAdminBranchProducts } from '../../../../modules/menu/branchProducts/listBranchProducts.service';
import { upsertAdminBranchProduct } from '../../../../modules/menu/branchProducts/upsertBranchProduct.service';
import { sendControllerError } from '../../../../middleware/error/controllerError';
import type { UpsertBranchProductPayload } from '../../../../schema/menu/branchProduct.schema';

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

function staffAuth(req: Request): NonNullable<Request['staffAuth']> {
  if (!req.staffAuth) {
    throw new AuthError('AUTH_FORBIDDEN', 403, 'Staff authorization is required');
  }
  return req.staffAuth;
}

export async function getAdminBranchProducts(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) return;
  try {
    const branchIdParam = req.params.branchId;
    const branchId = Array.isArray(branchIdParam) ? branchIdParam[0] ?? '' : branchIdParam;
    const result = await listAdminBranchProducts({
      organizationPrisma: req.tenant!.organizationPrisma,
      staff: staffAuth(req),
      branchIdParam: branchId,
    });
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    sendControllerError(error, res, 'getAdminBranchProducts');
  }
}

export async function putAdminBranchProduct(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) return;
  try {
    const branchIdParam = req.params.branchId;
    const productIdParam = req.params.productId;
    const branchId = Array.isArray(branchIdParam) ? branchIdParam[0] ?? '' : branchIdParam;
    const productId = Array.isArray(productIdParam) ? productIdParam[0] ?? '' : productIdParam;
    const item = await upsertAdminBranchProduct({
      organizationPrisma: req.tenant!.organizationPrisma,
      staff: staffAuth(req),
      branchIdParam: branchId,
      productIdParam: productId,
      payload: req.body as UpsertBranchProductPayload,
    });
    res.status(200).json({ success: true, data: { item } });
  } catch (error) {
    sendControllerError(error, res, 'putAdminBranchProduct');
  }
}
