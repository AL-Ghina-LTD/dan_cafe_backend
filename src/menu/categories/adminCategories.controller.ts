import type { Request, Response } from 'express';

import { AuthError } from '../../auth/errors';
import { MenuError } from '../errors';
import { readIsActivePatch } from '../sharedInput';
import {
  parseCategoryListFilters,
  parseCreateCategoryBody,
  parseUpdateCategoryBody,
} from './categoryInput';
import {
  createCategory,
  listAdminCategories,
  patchCategoryStatus,
  updateCategory,
} from './categoryServices';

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
  if (error instanceof MenuError || error instanceof AuthError) {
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

function staffAuth(req: Request): NonNullable<Request['staffAuth']> {
  if (!req.staffAuth) {
    throw new AuthError('AUTH_FORBIDDEN', 403, 'Staff authorization is required');
  }
  return req.staffAuth;
}

export async function getAdminCategories(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) return;
  try {
    const filters = parseCategoryListFilters(req.query as Record<string, unknown>);
    const result = await listAdminCategories({
      organizationPrisma: req.tenant!.organizationPrisma,
      staff: staffAuth(req),
      isActive: filters.isActive,
    });
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    sendError(error, res, 'getAdminCategories');
  }
}

export async function postAdminCategory(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) return;
  try {
    const category = await createCategory({
      organizationPrisma: req.tenant!.organizationPrisma,
      staff: staffAuth(req),
      payload: parseCreateCategoryBody(req.body),
    });
    res.status(201).json({ success: true, data: { category } });
  } catch (error) {
    sendError(error, res, 'postAdminCategory');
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
      payload: parseUpdateCategoryBody(req.body),
    });
    res.status(200).json({ success: true, data: { category } });
  } catch (error) {
    sendError(error, res, 'putAdminCategory');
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
      isActive: readIsActivePatch(req.body),
    });
    res.status(200).json({ success: true, data: { category } });
  } catch (error) {
    sendError(error, res, 'patchAdminCategoryStatus');
  }
}
