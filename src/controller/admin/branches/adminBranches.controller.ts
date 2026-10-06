import type { Request, Response } from 'express';
import { BranchStatus } from '@prisma/client-organization';

import { AuthError } from '../../../modules/auth/errors';
import { createBranch } from '../../../modules/branches/admin/createBranch.service';
import { listAdminBranches } from '../../../modules/branches/admin/listAdminBranches.service';
import { patchBranchStatus } from '../../../modules/branches/admin/patchBranchStatus.service';
import { updateBranch } from '../../../modules/branches/admin/updateBranch.service';
import { sendControllerError } from '../../../middleware/error/controllerError';
import {
  applyManagerBranchUpdateAuthorization,
  type CreateBranchPayload,
  type UpdateBranchPayload,
} from '../../../schema/branches/branches.schema';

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

export async function getAdminBranches(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) {
    return;
  }
  try {
    const staff = readStaffAuth(req);
    const result = await listAdminBranches({
      organizationPrisma: req.tenant!.organizationPrisma,
      staff,
    });
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    sendControllerError(error, res, 'getAdminBranches');
  }
}

export async function postAdminBranch(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) {
    return;
  }
  try {
    const payload = req.body as CreateBranchPayload;
    const branch = await createBranch({
      organizationPrisma: req.tenant!.organizationPrisma,
      payload,
    });
    res.status(201).json({ success: true, data: { branch } });
  } catch (error) {
    sendControllerError(error, res, 'postAdminBranch');
  }
}

export async function putAdminBranch(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) {
    return;
  }
  try {
    const staff = readStaffAuth(req);
    const idParam = req.params.id;
    const branchIdParam = Array.isArray(idParam) ? idParam[0] ?? '' : idParam;
    const raw = req.body as Record<string, unknown>;
    const payload = applyManagerBranchUpdateAuthorization(
      raw,
      raw as UpdateBranchPayload,
      staff.isOrganizationAdmin,
    );
    const branch = await updateBranch({
      organizationPrisma: req.tenant!.organizationPrisma,
      staff,
      branchIdParam,
      payload,
    });
    res.status(200).json({ success: true, data: { branch } });
  } catch (error) {
    sendControllerError(error, res, 'putAdminBranch');
  }
}

export async function patchAdminBranchStatus(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) {
    return;
  }
  try {
    const idParam = req.params.id;
    const branchIdParam = Array.isArray(idParam) ? idParam[0] ?? '' : idParam;
    const status = (req.body as { status: BranchStatus }).status;
    const branch = await patchBranchStatus({
      organizationPrisma: req.tenant!.organizationPrisma,
      branchIdParam,
      status,
    });
    res.status(200).json({ success: true, data: { branch } });
  } catch (error) {
    sendControllerError(error, res, 'patchAdminBranchStatus');
  }
}
