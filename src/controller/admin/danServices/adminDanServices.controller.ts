import type { Request, Response } from 'express';
import { Prisma } from '@prisma/client-organization';

import { sendControllerError } from '../../../middleware/error/controllerError';
import * as catalogueAdmin from '../../../modules/danServices/admin/adminCatalogue.service';
import { normalizeListLimit, normalizeListPage } from '../../../modules/orders/listPagination';
import type { DanServicesSlugIdParam } from '../../../schema/danServices/danServices.schema';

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

export async function adminGetRoastery(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) return;
  try {
    const data = await catalogueAdmin.adminGetRoastery(req.tenant!.organizationPrisma);
    res.status(200).json({ success: true, data });
  } catch (error) {
    sendControllerError(error, res, 'adminGetRoastery');
  }
}

export async function adminUpdateRoastery(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) return;
  try {
    const data = await catalogueAdmin.adminUpdateRoastery(
      req.tenant!.organizationPrisma,
      req.body,
    );
    res.status(200).json({ success: true, data });
  } catch (error) {
    sendControllerError(error, res, 'adminUpdateRoastery');
  }
}

export async function adminListCrops(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) return;
  try {
    const page = normalizeListPage(req.query.page);
    const limit = normalizeListLimit(req.query.limit, 50, 20);
    const data = await catalogueAdmin.adminListCrops(req.tenant!.organizationPrisma, page, limit);
    res.status(200).json({ success: true, data });
  } catch (error) {
    sendControllerError(error, res, 'adminListCrops');
  }
}

export async function adminUpsertCrop(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) return;
  try {
    const params = req.params as DanServicesSlugIdParam;
    const data = await catalogueAdmin.adminUpsertCrop(
      req.tenant!.organizationPrisma,
      params.id,
      req.body as Prisma.DanServiceCropCreateInput,
    );
    res.status(200).json({ success: true, data });
  } catch (error) {
    sendControllerError(error, res, 'adminUpsertCrop');
  }
}

export async function adminPatchCropStatus(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) return;
  try {
    const params = req.params as DanServicesSlugIdParam;
    const body = req.body as { isActive: boolean };
    const data = await catalogueAdmin.adminPatchCropStatus(
      req.tenant!.organizationPrisma,
      params.id,
      body.isActive,
    );
    res.status(200).json({ success: true, data });
  } catch (error) {
    sendControllerError(error, res, 'adminPatchCropStatus');
  }
}

export async function adminGetCropsPage(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) return;
  try {
    const data = await catalogueAdmin.adminGetCropsPage(req.tenant!.organizationPrisma);
    res.status(200).json({ success: true, data });
  } catch (error) {
    sendControllerError(error, res, 'adminGetCropsPage');
  }
}

export async function adminUpdateCropsPage(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) return;
  try {
    const data = await catalogueAdmin.adminUpdateCropsPage(
      req.tenant!.organizationPrisma,
      req.body as { titleEn: string; titleAr: string; headlineEn: string; headlineAr: string },
    );
    res.status(200).json({ success: true, data });
  } catch (error) {
    sendControllerError(error, res, 'adminUpdateCropsPage');
  }
}

export async function adminListCorners(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) return;
  try {
    const page = normalizeListPage(req.query.page);
    const limit = normalizeListLimit(req.query.limit, 50, 20);
    const data = await catalogueAdmin.adminListCorners(req.tenant!.organizationPrisma, page, limit);
    res.status(200).json({ success: true, data });
  } catch (error) {
    sendControllerError(error, res, 'adminListCorners');
  }
}

export async function adminUpsertCorner(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) return;
  try {
    const params = req.params as DanServicesSlugIdParam;
    const data = await catalogueAdmin.adminUpsertCorner(
      req.tenant!.organizationPrisma,
      params.id,
      req.body as Prisma.DanServiceCornerCreateInput,
    );
    res.status(200).json({ success: true, data });
  } catch (error) {
    sendControllerError(error, res, 'adminUpsertCorner');
  }
}

export async function adminPatchCornerStatus(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) return;
  try {
    const params = req.params as DanServicesSlugIdParam;
    const body = req.body as { isActive: boolean };
    const data = await catalogueAdmin.adminPatchCornerStatus(
      req.tenant!.organizationPrisma,
      params.id,
      body.isActive,
    );
    res.status(200).json({ success: true, data });
  } catch (error) {
    sendControllerError(error, res, 'adminPatchCornerStatus');
  }
}

export async function adminListCornerChoices(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) return;
  try {
    const data = await catalogueAdmin.adminListCornerChoices(req.tenant!.organizationPrisma);
    res.status(200).json({ success: true, data });
  } catch (error) {
    sendControllerError(error, res, 'adminListCornerChoices');
  }
}

export async function adminUpsertCornerChoice(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) return;
  try {
    const params = req.params as DanServicesSlugIdParam;
    const data = await catalogueAdmin.adminUpsertCornerChoice(
      req.tenant!.organizationPrisma,
      params.id,
      req.body as Prisma.DanServiceCornerChoiceCreateInput,
    );
    res.status(200).json({ success: true, data });
  } catch (error) {
    sendControllerError(error, res, 'adminUpsertCornerChoice');
  }
}

export async function adminPatchCornerChoiceStatus(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) return;
  try {
    const params = req.params as DanServicesSlugIdParam;
    const body = req.body as { isActive: boolean };
    const data = await catalogueAdmin.adminPatchCornerChoiceStatus(
      req.tenant!.organizationPrisma,
      params.id,
      body.isActive,
    );
    res.status(200).json({ success: true, data });
  } catch (error) {
    sendControllerError(error, res, 'adminPatchCornerChoiceStatus');
  }
}

export async function adminListPackages(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) return;
  try {
    const page = normalizeListPage(req.query.page);
    const limit = normalizeListLimit(req.query.limit, 50, 20);
    const data = await catalogueAdmin.adminListPackages(req.tenant!.organizationPrisma, page, limit);
    res.status(200).json({ success: true, data });
  } catch (error) {
    sendControllerError(error, res, 'adminListPackages');
  }
}

export async function adminUpsertPackage(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) return;
  try {
    const params = req.params as DanServicesSlugIdParam;
    const data = await catalogueAdmin.adminUpsertPackage(
      req.tenant!.organizationPrisma,
      params.id,
      req.body as Prisma.DanServicePackageCreateInput,
    );
    res.status(200).json({ success: true, data });
  } catch (error) {
    sendControllerError(error, res, 'adminUpsertPackage');
  }
}

export async function adminPatchPackageStatus(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) return;
  try {
    const params = req.params as DanServicesSlugIdParam;
    const body = req.body as { isActive: boolean };
    const data = await catalogueAdmin.adminPatchPackageStatus(
      req.tenant!.organizationPrisma,
      params.id,
      body.isActive,
    );
    res.status(200).json({ success: true, data });
  } catch (error) {
    sendControllerError(error, res, 'adminPatchPackageStatus');
  }
}