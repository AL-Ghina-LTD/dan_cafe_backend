import type { Request, Response } from 'express';

import { AuthError } from '../../auth/errors';
import { BranchError } from '../errors';
import { createBranch } from './createBranch.service';
import { listAdminBranches } from './listAdminBranches.service';
import { patchBranchStatus } from './patchBranchStatus.service';
import { updateBranch } from './updateBranch.service';
import {
  parseCreateBranchBody,
  parsePatchBranchStatusBody,
  parseUpdateBranchBody,
} from './branchInput';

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

function sendError(error: unknown, res: Response, context: string): void {
  if (error instanceof BranchError || error instanceof AuthError) {
    res.status(error.statusCode).json({
      success: false,
      error: error.code,
      message: error.message,
    });
    return;
  }
  console.error(`${context} failed:`, error);
  res.status(500).json({
    success: false,
    error: 'INTERNAL_ERROR',
    message: 'An unexpected error occurred',
  });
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
    sendError(error, res, 'getAdminBranches');
  }
}

export async function postAdminBranch(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) {
    return;
  }
  try {
    const payload = parseCreateBranchBody(req.body);
    const branch = await createBranch({
      organizationPrisma: req.tenant!.organizationPrisma,
      payload,
    });
    res.status(201).json({ success: true, data: { branch } });
  } catch (error) {
    sendError(error, res, 'postAdminBranch');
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
    const payload = parseUpdateBranchBody(req.body, {
      isOrganizationAdmin: staff.isOrganizationAdmin,
    });
    const branch = await updateBranch({
      organizationPrisma: req.tenant!.organizationPrisma,
      staff,
      branchIdParam,
      payload,
    });
    res.status(200).json({ success: true, data: { branch } });
  } catch (error) {
    sendError(error, res, 'putAdminBranch');
  }
}

export async function patchAdminBranchStatus(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) {
    return;
  }
  try {
    const idParam = req.params.id;
    const branchIdParam = Array.isArray(idParam) ? idParam[0] ?? '' : idParam;
    const status = parsePatchBranchStatusBody(req.body);
    const branch = await patchBranchStatus({
      organizationPrisma: req.tenant!.organizationPrisma,
      branchIdParam,
      status,
    });
    res.status(200).json({ success: true, data: { branch } });
  } catch (error) {
    sendError(error, res, 'patchAdminBranchStatus');
  }
}
