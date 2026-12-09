import type { Request, Response } from 'express';

import { getCustomerBranchBestSellingProducts } from '../../../modules/menu/customer/getBranchBestSellingProducts.service';
import { getCustomerBranchLatestProducts } from '../../../modules/menu/customer/getBranchLatestProducts.service';
import { getCustomerBranchMenu } from '../../../modules/menu/customer/getBranchMenu.service';
import { getCustomerBranchMenuCategories } from '../../../modules/menu/customer/getBranchMenuCategories.service';
import { sendControllerError } from '../../../middleware/error/controllerError';
import { getActiveBranchById } from '../../../modules/branches/getBranch.service';
import { listActiveBranches } from '../../../modules/branches/listBranches.service';
import type { ListCustomerBranchesQuery } from '../../../schema/branches/branches.schema';
import type { CustomerBranchBestSellingQuery } from '../../../schema/menu/customerBranchProducts.schema';
import type { CustomerBranchMenuQuery } from '../../../schema/menu/customerBranchMenu.schema';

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

function optionalCustomerUserId(req: Request): string | undefined {
  return req.customerAuth?.userId;
}

export async function getBranches(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) {
    return;
  }

  try {
    const query = req.query as ListCustomerBranchesQuery;
    const customerLocation =
      query.latitude !== undefined && query.longitude !== undefined
        ? { latitude: query.latitude, longitude: query.longitude }
        : undefined;

    const result = await listActiveBranches({
      organizationPrisma: req.tenant!.organizationPrisma,
      customerLocation,
    });
    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    sendControllerError(error, res, 'getBranches');
  }
}

export async function getBranchBestSellingProducts(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) {
    return;
  }

  try {
    const branchIdParam = req.params.branchId;
    const branchId = Array.isArray(branchIdParam) ? branchIdParam[0] ?? '' : branchIdParam;
    const query = req.query as CustomerBranchBestSellingQuery;
    const result = await getCustomerBranchBestSellingProducts({
      organizationPrisma: req.tenant!.organizationPrisma,
      branchIdParam: branchId,
      customerUserId: optionalCustomerUserId(req),
      limit: query.limit,
    });
    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    sendControllerError(error, res, 'getBranchBestSellingProducts');
  }
}

export async function getBranchLatestProducts(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) {
    return;
  }

  try {
    const branchIdParam = req.params.branchId;
    const branchId = Array.isArray(branchIdParam) ? branchIdParam[0] ?? '' : branchIdParam;
    const result = await getCustomerBranchLatestProducts({
      organizationPrisma: req.tenant!.organizationPrisma,
      branchIdParam: branchId,
      customerUserId: optionalCustomerUserId(req),
    });
    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    sendControllerError(error, res, 'getBranchLatestProducts');
  }
}

export async function getBranchMenuCategories(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) {
    return;
  }

  try {
    const branchIdParam = req.params.branchId;
    const branchId = Array.isArray(branchIdParam) ? branchIdParam[0] ?? '' : branchIdParam;
    const result = await getCustomerBranchMenuCategories({
      organizationPrisma: req.tenant!.organizationPrisma,
      branchIdParam: branchId,
    });
    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    sendControllerError(error, res, 'getBranchMenuCategories');
  }
}

export async function getBranchMenu(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) {
    return;
  }

  try {
    const branchIdParam = req.params.branchId;
    const branchId = Array.isArray(branchIdParam) ? branchIdParam[0] ?? '' : branchIdParam;
    const query = req.query as CustomerBranchMenuQuery;
    const menu = await getCustomerBranchMenu({
      organizationPrisma: req.tenant!.organizationPrisma,
      branchIdParam: branchId,
      customerUserId: optionalCustomerUserId(req),
      page: query.page,
      limit: query.limit,
      search: query.search,
      categoryId: query.categoryId,
      excludeCategoryCodes: query.excludeCategoryCodes,
    });
    res.status(200).json({
      success: true,
      data: menu,
    });
  } catch (error) {
    sendControllerError(error, res, 'getBranchMenu');
  }
}

export async function getBranchById(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) {
    return;
  }

  try {
    const idParam = req.params.id;
    const branchIdParam = Array.isArray(idParam) ? idParam[0] ?? '' : idParam;
    const branch = await getActiveBranchById({
      organizationPrisma: req.tenant!.organizationPrisma,
      branchIdParam,
    });
    res.status(200).json({
      success: true,
      data: { branch },
    });
  } catch (error) {
    sendControllerError(error, res, 'getBranchById');
  }
}
