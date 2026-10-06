import type { Request, Response } from 'express';

import { AuthError } from '../../../../modules/auth/errors';
import {
  createProduct,
  getAdminProductById,
  listAdminProducts,
  patchProductStatus,
  updateProduct,
} from '../../../../modules/menu/products/productServices';
import { sendControllerError } from '../../../../middleware/error/controllerError';
import {
  type CreateProductPayload,
  toProductListFilters,
  type UpdateProductPayload,
} from '../../../../schema/menu/product.schema';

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

export async function getAdminProducts(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) return;
  try {
    const result = await listAdminProducts({
      organizationPrisma: req.tenant!.organizationPrisma,
      staff: staffAuth(req),
      filters: toProductListFilters(
        req.query as {
          categoryId?: string;
          isActive?: 'true' | 'false';
          search?: string;
        },
      ),
    });
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    sendControllerError(error, res, 'getAdminProducts');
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
    sendControllerError(error, res, 'getAdminProductById');
  }
}

export async function postAdminProduct(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) return;
  try {
    const product = await createProduct({
      organizationPrisma: req.tenant!.organizationPrisma,
      staff: staffAuth(req),
      payload: req.body as CreateProductPayload,
    });
    res.status(201).json({ success: true, data: { product } });
  } catch (error) {
    sendControllerError(error, res, 'postAdminProduct');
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
      payload: req.body as UpdateProductPayload,
    });
    res.status(200).json({ success: true, data: { product } });
  } catch (error) {
    sendControllerError(error, res, 'putAdminProduct');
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
      isActive: (req.body as { isActive: boolean }).isActive,
    });
    res.status(200).json({ success: true, data: { product } });
  } catch (error) {
    sendControllerError(error, res, 'patchAdminProductStatus');
  }
}
