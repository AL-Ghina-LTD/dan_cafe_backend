import type { Request, Response } from 'express';

import { AuthError } from '../../../../modules/auth/errors';
import {
  createCategory,
  listAdminCategories,
  patchCategoryStatus,
  updateCategory,
} from '../../../../modules/menu/categories/categoryServices';
import { sendControllerError } from '../../../../middleware/error/controllerError';
import {
  type CreateCategoryPayload,
  toCategoryListFilters,
  type UpdateCategoryPayload,
} from '../../../../schema/menu/category.schema';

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

export async function getAdminCategories(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) return;
  try {
    const filters = toCategoryListFilters(
      req.query as { isActive?: 'true' | 'false' },
    );
    const result = await listAdminCategories({
      organizationPrisma: req.tenant!.organizationPrisma,
      staff: staffAuth(req),
      isActive: filters.isActive,
    });
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    sendControllerError(error, res, 'getAdminCategories');
  }
}

export async function postAdminCategory(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) return;
  try {
    const category = await createCategory({
      organizationPrisma: req.tenant!.organizationPrisma,
      staff: staffAuth(req),
      payload: req.body as CreateCategoryPayload,
    });
    res.status(201).json({ success: true, data: { category } });
  } catch (error) {
    sendControllerError(error, res, 'postAdminCategory');
  }
}

export async function putAdminCategory(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) return;
  try {
    const idParam = req.params.id;
    const categoryIdParam = Array.isArray(idParam) ? idParam[0] ?? '' : idParam;
    const category = await updateCategory({
      organizationPrisma: req.tenant!.organizationPrisma,
      staff: staffAuth(req),
      categoryIdParam,
      payload: req.body as UpdateCategoryPayload,
    });
    res.status(200).json({ success: true, data: { category } });
  } catch (error) {
    sendControllerError(error, res, 'putAdminCategory');
  }
}

export async function patchAdminCategoryStatus(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) return;
  try {
    const idParam = req.params.id;
    const categoryIdParam = Array.isArray(idParam) ? idParam[0] ?? '' : idParam;
    const category = await patchCategoryStatus({
      organizationPrisma: req.tenant!.organizationPrisma,
      staff: staffAuth(req),
      categoryIdParam,
      isActive: (req.body as { isActive: boolean }).isActive,
    });
    res.status(200).json({ success: true, data: { category } });
  } catch (error) {
    sendControllerError(error, res, 'patchAdminCategoryStatus');
  }
}
