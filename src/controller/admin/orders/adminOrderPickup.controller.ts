import type { Request, Response } from 'express';

import { AuthError } from '../../../modules/auth/errors';
import { lookupAdminOrderForPickup } from '../../../modules/orders/pickup/lookupOrderForPickup.service';
import { confirmAdminOrderPickup } from '../../../modules/orders/pickup/confirmOrderPickup.service';
import { sendControllerError } from '../../../middleware/error/controllerError';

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

function readStaffAuth(req: Request): NonNullable<Request['staffAuth']> {
  if (!req.staffAuth) {
    throw new AuthError('AUTH_FORBIDDEN', 403, 'Staff authorization is required');
  }
  return req.staffAuth;
}

export async function postAdminBranchPickupLookup(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) {
    return;
  }

  try {
    const staff = readStaffAuth(req);
    const body = req.body as { pickupQrToken?: string; orderNumber?: string };
    const order = await lookupAdminOrderForPickup({
      organizationPrisma: req.tenant!.organizationPrisma,
      staff,
      branchIdParam: req.params.branchId as string,
      pickupQrTokenRaw: body.pickupQrToken,
      orderNumberRaw: body.orderNumber,
    });
    res.status(200).json({ success: true, data: order });
  } catch (error) {
    sendControllerError(error, res, 'postAdminBranchPickupLookup');
  }
}

export async function postAdminOrderConfirmPickup(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) {
    return;
  }

  try {
    const staff = readStaffAuth(req);
    const body = (req.body ?? {}) as { pickupQrToken?: string };
    const result = await confirmAdminOrderPickup({
      organizationPrisma: req.tenant!.organizationPrisma,
      organizationId: req.tenant!.organizationId,
      staff,
      orderIdParam: req.params.orderId as string,
      pickupQrTokenRaw: body.pickupQrToken,
    });
    res.status(200).json({ success: true, data: result.order });
  } catch (error) {
    sendControllerError(error, res, 'postAdminOrderConfirmPickup');
  }
}
