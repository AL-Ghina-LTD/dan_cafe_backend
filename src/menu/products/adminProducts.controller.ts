import type { Request, Response } from 'express';

import { AuthError } from '../../auth/errors';
import { MenuError } from '../errors';
import { readIsActivePatch } from '../sharedInput';
import {
  parseCreateProductBody,
  parseProductListFilters,
  parseUpdateProductBody,
} from './productInput';
import {
  createProduct,
  getAdminProductById,
  listAdminProducts,
  patchProductStatus,
  updateProduct,
} from './productServices';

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

export async function getAdminProducts(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) return;
  try {
    const result = await listAdminProducts({
      organizationPrisma: req.tenant!.organizationPrisma,
      staff: staffAuth(req),
      filters: parseProductListFilters(req.query as Record<string, unknown>),
    });
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    sendError(error, res, 'getAdminProducts');
  }
}

export async function getAdminProductByIdHandler(
  req: Request,
  res: Response,
): Promise<void> {
  if (!requireTenant(req, res)) return;
  try {
    const idParam = req.params.id;
    const productIdParam = Array.isArray(idParam) ? idParam[0] ?? '' : idParam;
    const product = await getAdminProductById({
      organizationPrisma: req.tenant!.organizationPrisma,
      staff: staffAuth(req),
      productIdParam,
    });
    res.status(200).json({ success: true, data: { product } });
  } catch (error) {
    sendError(error, res, 'getAdminProductById');
  }
}

export async function postAdminProduct(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) return;
  try {
    const product = await createProduct({
      organizationPrisma: req.tenant!.organizationPrisma,
      staff: staffAuth(req),
      payload: parseCreateProductBody(req.body),
    });
    res.status(201).json({ success: true, data: { product } });
  } catch (error) {
    sendError(error, res, 'postAdminProduct');
  }
}

export async function putAdminProduct(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) return;
  try {
    const idParam = req.params.id;
    const productIdParam = Array.isArray(idParam) ? idParam[0] ?? '' : idParam;
    const product = await updateProduct({
      organizationPrisma: req.tenant!.organizationPrisma,
      staff: staffAuth(req),
      productIdParam,
      payload: parseUpdateProductBody(req.body),
    });
    res.status(200).json({ success: true, data: { product } });
  } catch (error) {
    sendError(error, res, 'putAdminProduct');
  }
}

export async function patchAdminProductStatus(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) return;
  try {
    const idParam = req.params.id;
    const productIdParam = Array.isArray(idParam) ? idParam[0] ?? '' : idParam;
    const product = await patchProductStatus({
      organizationPrisma: req.tenant!.organizationPrisma,
      staff: staffAuth(req),
      productIdParam,
      isActive: readIsActivePatch(req.body),
    });
    res.status(200).json({ success: true, data: { product } });
  } catch (error) {
    sendError(error, res, 'patchAdminProductStatus');
  }
}
