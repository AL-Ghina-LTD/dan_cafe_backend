import type { Request, Response } from 'express';

import { sendControllerError } from '../../../middleware/error/controllerError';
import { AuthError } from '../../../modules/auth/errors';
import { addCustomerFavourite } from '../../../modules/favourites/addCustomerFavourite.service';
import { listCustomerFavourites } from '../../../modules/favourites/listCustomerFavourites.service';
import { removeCustomerFavourite } from '../../../modules/favourites/removeCustomerFavourite.service';
import type {
  AddCustomerFavouriteBody,
  ListCustomerFavouritesQuery,
} from '../../../schema/favourites/customerFavourites.schema';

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

function readCustomerAuth(req: Request, res: Response): { userId: string } | null {
  if (!req.customerAuth) {
    res.status(401).json({
      success: false,
      error: 'AUTH_ACCESS_TOKEN_REQUIRED',
      message: 'Access token is required',
    });
    return null;
  }
  return req.customerAuth;
}

export async function getCustomerFavourites(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) {
    return;
  }

  const customer = readCustomerAuth(req, res);
  if (!customer) return;

  try {
    const query = req.query as unknown as ListCustomerFavouritesQuery;
    const result = await listCustomerFavourites({
      organizationPrisma: req.tenant!.organizationPrisma,
      customerUserId: customer.userId,
      branchIdParam: query.branchId,
    });
    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    sendControllerError(error, res, 'getCustomerFavourites');
  }
}

export async function postCustomerFavourite(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) {
    return;
  }

  const customer = readCustomerAuth(req, res);
  if (!customer) return;

  try {
    const body = req.body as AddCustomerFavouriteBody;
    const result = await addCustomerFavourite({
      organizationPrisma: req.tenant!.organizationPrisma,
      customerUserId: customer.userId,
      productIdParam: body.productId,
    });
    res.status(result.created ? 201 : 200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    sendControllerError(error, res, 'postCustomerFavourite');
  }
}

export async function deleteCustomerFavourite(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) {
    return;
  }

  const customer = readCustomerAuth(req, res);
  if (!customer) return;

  try {
    const productIdParam = req.params.productId;
    const productId = Array.isArray(productIdParam) ? productIdParam[0] ?? '' : productIdParam;
    const result = await removeCustomerFavourite({
      organizationPrisma: req.tenant!.organizationPrisma,
      customerUserId: customer.userId,
      productIdParam: productId,
    });
    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    if (error instanceof AuthError) {
      sendControllerError(error, res, 'deleteCustomerFavourite');
      return;
    }
    sendControllerError(error, res, 'deleteCustomerFavourite');
  }
}