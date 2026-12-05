import type { Request, Response } from 'express';

import { sendControllerError } from '../../../middleware/error/controllerError';
import {
  getStaffDanServiceEnquiryById,
  listStaffDanServiceEnquiries,
  patchStaffDanServiceEnquiryStatus,
} from '../../../modules/danServices/listEnquiries.service';
import type {
  DanServicesIdParam,
  DanServicesListQuery,
  PatchDanServiceEnquiryStatusBody,
} from '../../../schema/danServices/danServices.schema';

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

export async function getStaffServicesEnquiries(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) return;
  try {
    const query = req.query as DanServicesListQuery;
    const data = await listStaffDanServiceEnquiries({
      organizationPrisma: req.tenant!.organizationPrisma,
      page: query.page,
      limit: query.limit,
      type: query.type,
      status: query.status,
      search: query.search,
    });
    res.status(200).json({ success: true, data });
  } catch (error) {
    sendControllerError(error, res, 'getStaffServicesEnquiries');
  }
}

export async function getStaffServicesEnquiryById(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) return;
  try {
    const params = req.params as DanServicesIdParam;
    const data = await getStaffDanServiceEnquiryById({
      organizationPrisma: req.tenant!.organizationPrisma,
      enquiryId: params.id,
    });
    res.status(200).json({ success: true, data });
  } catch (error) {
    sendControllerError(error, res, 'getStaffServicesEnquiryById');
  }
}

export async function patchStaffServicesEnquiry(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) return;
  try {
    const params = req.params as DanServicesIdParam;
    const body = req.body as PatchDanServiceEnquiryStatusBody;
    const data = await patchStaffDanServiceEnquiryStatus({
      organizationPrisma: req.tenant!.organizationPrisma,
      enquiryId: params.id,
      status: body.status,
    });
    res.status(200).json({ success: true, data });
  } catch (error) {
    sendControllerError(error, res, 'patchStaffServicesEnquiry');
  }
}
