import type { Request, Response } from 'express';

import { AuthError } from '../../../modules/auth/errors';
import {
  createStaff,
  getStaffById,
  listStaff,
  patchStaffStatus,
  replaceStaffBranches,
  updateStaff,
} from '../../../modules/staff/staff.service';
import { sendControllerError } from '../../../middleware/error/controllerError';
import type { CreateStaffPayload } from '../../../modules/staff/staff.service';
import type { StaffApiStatus } from '../../../modules/staff/staff.dto';
import { toStaffListFilters } from '../../../schema/staff/staff.schema';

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

function requireAdminActor(req: Request): string {
  if (!req.staffAuth?.isOrganizationAdmin) {
    throw new AuthError('AUTH_FORBIDDEN', 403, 'You do not have permission for this action');
  }
  return req.staffAuth.userId;
}

export async function getAdminStaffList(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) return;
  try {
    requireAdminActor(req);
    const result = await listStaff({
      organizationPrisma: req.tenant!.organizationPrisma,
      filters: toStaffListFilters(
        req.query as {
          role?: string;
          status?: StaffApiStatus;
          search?: string;
        },
      ),
    });
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    sendControllerError(error, res, 'getAdminStaffList');
  }
}

export async function getAdminStaffById(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) return;
  try {
    requireAdminActor(req);
    const staffIdParam = req.params.staffId;
    const id = Array.isArray(staffIdParam) ? staffIdParam[0] ?? '' : staffIdParam;
    const staff = await getStaffById({
      organizationPrisma: req.tenant!.organizationPrisma,
      staffIdParam: id,
    });
    res.status(200).json({ success: true, data: { staff } });
  } catch (error) {
    sendControllerError(error, res, 'getAdminStaffById');
  }
}

export async function postAdminStaff(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) return;
  try {
    const assignedByUserId = requireAdminActor(req);
    const staff = await createStaff({
      organizationPrisma: req.tenant!.organizationPrisma,
      assignedByUserId,
      payload: req.body as CreateStaffPayload,
    });
    res.status(201).json({ success: true, data: { staff } });
  } catch (error) {
    sendControllerError(error, res, 'postAdminStaff');
  }
}

export async function putAdminStaff(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) return;
  try {
    requireAdminActor(req);
    const staffIdParam = req.params.staffId;
    const id = Array.isArray(staffIdParam) ? staffIdParam[0] ?? '' : staffIdParam;
    const staff = await updateStaff({
      organizationPrisma: req.tenant!.organizationPrisma,
      staffIdParam: id,
      payload: req.body as { fullName?: string; email?: string },
    });
    res.status(200).json({ success: true, data: { staff } });
  } catch (error) {
    sendControllerError(error, res, 'putAdminStaff');
  }
}

export async function patchAdminStaffStatus(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) return;
  try {
    requireAdminActor(req);
    const staffIdParam = req.params.staffId;
    const id = Array.isArray(staffIdParam) ? staffIdParam[0] ?? '' : staffIdParam;
    const staff = await patchStaffStatus({
      organizationPrisma: req.tenant!.organizationPrisma,
      staffIdParam: id,
      status: (req.body as { status: StaffApiStatus }).status,
    });
    res.status(200).json({ success: true, data: { staff } });
  } catch (error) {
    sendControllerError(error, res, 'patchAdminStaffStatus');
  }
}

export async function putAdminStaffBranches(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) return;
  try {
    requireAdminActor(req);
    const staffIdParam = req.params.staffId;
    const id = Array.isArray(staffIdParam) ? staffIdParam[0] ?? '' : staffIdParam;
    const staff = await replaceStaffBranches({
      organizationPrisma: req.tenant!.organizationPrisma,
      staffIdParam: id,
      branchIds: (req.body as { branchIds: string[] }).branchIds,
    });
    res.status(200).json({ success: true, data: { staff } });
  } catch (error) {
    sendControllerError(error, res, 'putAdminStaffBranches');
  }
}
