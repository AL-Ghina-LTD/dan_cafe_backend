import type { Request, Response } from 'express';

import { getCustomerBranchMenu } from '../../../modules/menu/customer/getBranchMenu.service';
import { sendControllerError } from '../../../middleware/error/controllerError';
import { getActiveBranchById } from '../../../modules/branches/getBranch.service';
import { listActiveBranches } from '../../../modules/branches/listBranches.service';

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

export async function getBranches(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) {
    return;
  }

  try {
    const result = await listActiveBranches({
      organizationPrisma: req.tenant!.organizationPrisma,
    });
    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    console.error('getBranches failed:', error);
    res.status(500).json({
      success: false,
      error: 'INTERNAL_ERROR',
      message: 'An unexpected error occurred',
    });
  }
}

export async function getBranchMenu(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) {
    return;
  }

  try {
    const branchIdParam = req.params.branchId;
    const branchId = Array.isArray(branchIdParam) ? branchIdParam[0] ?? '' : branchIdParam;
    const menu = await getCustomerBranchMenu({
      organizationPrisma: req.tenant!.organizationPrisma,
      branchIdParam: branchId,
    });
    res.status(200).json({
      success: true,
      data: menu,
    });
  } catch (error) {
    sendControllerError(error, res, 'getBranchMenu');
  }
}

export async function getBranchById(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) {
    return;
  }

  try {
    const idParam = req.params.id;
    const branchIdParam = Array.isArray(idParam) ? idParam[0] ?? '' : idParam;
    const branch = await getActiveBranchById({
      organizationPrisma: req.tenant!.organizationPrisma,
      branchIdParam,
    });
    res.status(200).json({
      success: true,
      data: { branch },
    });
  } catch (error) {
    sendControllerError(error, res, 'getBranchById');
  }
}
