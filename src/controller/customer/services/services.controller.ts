import type { Request, Response } from 'express';

import { sendControllerError } from '../../../middleware/error/controllerError';
import { createDanServiceEnquiry } from '../../../modules/danServices/createEnquiry.service';
import {
  getDanServicesBusiness,
  getDanServicesCornerById,
  getDanServicesCropById,
  getDanServicesHospitality,
  getDanServicesHub,
  getDanServicesPackageById,
  getDanServicesRoastery,
  listDanServicesCornerChoices,
  listDanServicesCorners,
  listDanServicesCrops,
  listDanServicesPackages,
} from '../../../modules/danServices/content/getContent.service';
import {
  getCustomerDanServiceEnquiryById,
  listCustomerDanServiceEnquiries,
} from '../../../modules/danServices/listEnquiries.service';
import { readDanServiceEnquiryIdempotencyKey } from '../../../modules/danServices/enquiryIdempotency';
import { normalizeListLimit, normalizeListPage } from '../../../modules/orders/listPagination';
import type {
  CreateDanServiceEnquiryBody,
  DanServicesIdParam,
  DanServicesListQuery,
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

function readCustomerUserId(req: Request, res: Response): string | null {
  const userId = req.customerAuth?.userId;
  if (!userId) {
    res.status(401).json({
      success: false,
      error: 'UNAUTHORIZED',
      message: 'Customer authentication required',
    });
    return null;
  }
  return userId;
}

function paramId(req: Request): string {
  const raw = req.params.id;
  return Array.isArray(raw) ? raw[0] ?? '' : raw ?? '';
}

export async function getServicesHub(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) return;
  try {
    res.status(200).json({ success: true, data: getDanServicesHub() });
  } catch (error) {
    sendControllerError(error, res, 'getServicesHub');
  }
}

export async function getServicesBusiness(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) return;
  try {
    res.status(200).json({ success: true, data: getDanServicesBusiness() });
  } catch (error) {
    sendControllerError(error, res, 'getServicesBusiness');
  }
}

export async function getServicesRoastery(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) return;
  try {
    res.status(200).json({
      success: true,
      data: await getDanServicesRoastery(req.tenant!.organizationPrisma),
    });
  } catch (error) {
    sendControllerError(error, res, 'getServicesRoastery');
  }
}

export async function getServicesCrops(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) return;
  try {
    const page = normalizeListPage(req.query.page);
    const limit = normalizeListLimit(req.query.limit, 50, 20);
    res.status(200).json({
      success: true,
      data: await listDanServicesCrops(req.tenant!.organizationPrisma, page, limit),
    });
  } catch (error) {
    sendControllerError(error, res, 'getServicesCrops');
  }
}

export async function getServicesCropById(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) return;
  try {
    res.status(200).json({
      success: true,
      data: await getDanServicesCropById(req.tenant!.organizationPrisma, paramId(req)),
    });
  } catch (error) {
    sendControllerError(error, res, 'getServicesCropById');
  }
}

export async function getServicesHospitality(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) return;
  try {
    res.status(200).json({ success: true, data: getDanServicesHospitality() });
  } catch (error) {
    sendControllerError(error, res, 'getServicesHospitality');
  }
}

export async function getServicesCorners(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) return;
  try {
    const page = normalizeListPage(req.query.page);
    const limit = normalizeListLimit(req.query.limit, 50, 20);
    res.status(200).json({
      success: true,
      data: await listDanServicesCorners(req.tenant!.organizationPrisma, page, limit),
    });
  } catch (error) {
    sendControllerError(error, res, 'getServicesCorners');
  }
}

export async function getServicesCornerById(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) return;
  try {
    res.status(200).json({
      success: true,
      data: await getDanServicesCornerById(req.tenant!.organizationPrisma, paramId(req)),
    });
  } catch (error) {
    sendControllerError(error, res, 'getServicesCornerById');
  }
}

export async function getServicesCornerChoices(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) return;
  try {
    res.status(200).json({
      success: true,
      data: await listDanServicesCornerChoices(req.tenant!.organizationPrisma),
    });
  } catch (error) {
    sendControllerError(error, res, 'getServicesCornerChoices');
  }
}

export async function getServicesPackages(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) return;
  try {
    const page = normalizeListPage(req.query.page);
    const limit = normalizeListLimit(req.query.limit, 50, 20);
    res.status(200).json({
      success: true,
      data: await listDanServicesPackages(req.tenant!.organizationPrisma, page, limit),
    });
  } catch (error) {
    sendControllerError(error, res, 'getServicesPackages');
  }
}

export async function getServicesPackageById(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) return;
  try {
    res.status(200).json({
      success: true,
      data: await getDanServicesPackageById(req.tenant!.organizationPrisma, paramId(req)),
    });
  } catch (error) {
    sendControllerError(error, res, 'getServicesPackageById');
  }
}

export async function postServicesEnquiry(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) return;
  const customerUserId = readCustomerUserId(req, res);
  if (!customerUserId) return;

  try {
    const body = req.body as CreateDanServiceEnquiryBody;
    const data = await createDanServiceEnquiry({
      organizationPrisma: req.tenant!.organizationPrisma,
      organizationSlug: req.tenant!.organizationSlug,
      customerUserId,
      body,
      idempotencyKey: readDanServiceEnquiryIdempotencyKey(req.headers['idempotency-key']),
    });
    res.status(201).json({
      success: true,
      message: 'Enquiry received',
      data,
    });
  } catch (error) {
    sendControllerError(error, res, 'postServicesEnquiry');
  }
}

export async function getOwnServicesEnquiries(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) return;
  const customerUserId = readCustomerUserId(req, res);
  if (!customerUserId) return;

  try {
    const query = req.query as DanServicesListQuery;
    const data = await listCustomerDanServiceEnquiries({
      organizationPrisma: req.tenant!.organizationPrisma,
      customerUserId,
      page: query.page,
      limit: query.limit,
      type: query.type,
      status: query.status,
    });
    res.status(200).json({ success: true, data });
  } catch (error) {
    sendControllerError(error, res, 'getOwnServicesEnquiries');
  }
}

export async function getOwnServicesEnquiryById(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) return;
  const customerUserId = readCustomerUserId(req, res);
  if (!customerUserId) return;

  try {
    const params = req.params as DanServicesIdParam;
    const data = await getCustomerDanServiceEnquiryById({
      organizationPrisma: req.tenant!.organizationPrisma,
      customerUserId,
      enquiryId: params.id,
    });
    res.status(200).json({ success: true, data });
  } catch (error) {
    sendControllerError(error, res, 'getOwnServicesEnquiryById');
  }
}
