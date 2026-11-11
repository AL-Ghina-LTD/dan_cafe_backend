import type { Request, Response } from 'express';
import type { OrderStatus, PaymentStatus } from '@prisma/client-organization';

import { AuthError } from '../../../modules/auth/errors';
import { getAdminOrder } from '../../../modules/orders/admin/getOrder.service';
import { listAdminOrders } from '../../../modules/orders/admin/listOrders.service';
import { acceptAdminOrder } from '../../../modules/orders/lifecycle/branchAcceptOrder.service';
import { declineAdminOrder } from '../../../modules/orders/lifecycle/branchDeclineOrder.service';
import { approveAdminOrderCancellationRequest } from '../../../modules/orders/lifecycle/approveCancellationRequest.service';
import { rejectAdminOrderCancellationRequest } from '../../../modules/orders/lifecycle/rejectCancellationRequest.service';
import { updateAdminOrderFulfillmentStatus } from '../../../modules/orders/lifecycle/updateFulfillmentStatus.service';
import { deleteAdminOrder } from '../../../modules/orders/admin/deleteAdminOrder.service';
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

export async function getAdminOrders(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) {
    return;
  }

  try {
    const staff = readStaffAuth(req);
    const query = req.query as {
      branchId?: string;
      status?: OrderStatus;
      paymentStatus?: PaymentStatus;
      orderNumber?: string;
      page?: number;
      limit?: number;
    };

    const result = await listAdminOrders({
      organizationPrisma: req.tenant!.organizationPrisma,
      staff,
      branchId: query.branchId,
      status: query.status,
      paymentStatus: query.paymentStatus,
      orderNumber: query.orderNumber,
      page: query.page,
      limit: query.limit,
    });

    res.status(200).json({ success: true, data: result });
  } catch (error) {
    sendControllerError(error, res, 'getAdminOrders');
  }
}

export async function getAdminOrderById(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) {
    return;
  }

  try {
    const staff = readStaffAuth(req);
    const orderId = req.params.orderId as string;

    const order = await getAdminOrder({
      organizationPrisma: req.tenant!.organizationPrisma,
      organizationId: req.tenant!.organizationId,
      staff,
      orderIdParam: orderId,
    });

    res.status(200).json({ success: true, data: order });
  } catch (error) {
    sendControllerError(error, res, 'getAdminOrderById');
  }
}

export async function postAdminOrderAccept(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) {
    return;
  }

  try {
    const staff = readStaffAuth(req);
    const result = await acceptAdminOrder({
      organizationPrisma: req.tenant!.organizationPrisma,
      organizationId: req.tenant!.organizationId,
      staff,
      orderIdParam: req.params.orderId as string,
    });
    res.status(result.changed ? 200 : 200).json({ success: true, data: result.order });
  } catch (error) {
    sendControllerError(error, res, 'postAdminOrderAccept');
  }
}

export async function postAdminOrderDecline(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) {
    return;
  }

  try {
    const staff = readStaffAuth(req);
    const body = req.body as { reason?: string | null };
    const result = await declineAdminOrder({
      organizationPrisma: req.tenant!.organizationPrisma,
      organizationId: req.tenant!.organizationId,
      staff,
      orderIdParam: req.params.orderId as string,
      reason: body.reason,
    });
    res.status(200).json({ success: true, data: result.order });
  } catch (error) {
    sendControllerError(error, res, 'postAdminOrderDecline');
  }
}

export async function postAdminOrderCancellationApprove(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) {
    return;
  }

  try {
    const staff = readStaffAuth(req);
    const body = req.body as { reviewNote?: string | null };
    const result = await approveAdminOrderCancellationRequest({
      organizationPrisma: req.tenant!.organizationPrisma,
      organizationId: req.tenant!.organizationId,
      staff,
      orderIdParam: req.params.orderId as string,
      reviewNote: body.reviewNote,
    });
    res.status(200).json({ success: true, data: result.order });
  } catch (error) {
    sendControllerError(error, res, 'postAdminOrderCancellationApprove');
  }
}

export async function patchAdminOrderFulfillmentStatus(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) {
    return;
  }

  try {
    const staff = readStaffAuth(req);
    const body = req.body as { status?: string };
    const result = await updateAdminOrderFulfillmentStatus({
      organizationPrisma: req.tenant!.organizationPrisma,
      organizationId: req.tenant!.organizationId,
      staff,
      orderIdParam: req.params.orderId as string,
      targetStatusRaw: body.status,
    });
    res.status(200).json({ success: true, data: result.order });
  } catch (error) {
    sendControllerError(error, res, 'patchAdminOrderFulfillmentStatus');
  }
}

export async function postAdminOrderCancellationReject(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) {
    return;
  }

  try {
    const staff = readStaffAuth(req);
    const body = req.body as { reviewNote?: string | null };
    const result = await rejectAdminOrderCancellationRequest({
      organizationPrisma: req.tenant!.organizationPrisma,
      organizationId: req.tenant!.organizationId,
      staff,
      orderIdParam: req.params.orderId as string,
      reviewNote: body.reviewNote,
    });
    res.status(200).json({ success: true, data: result.order });
  } catch (error) {
    sendControllerError(error, res, 'postAdminOrderCancellationReject');
  }
}

export async function deleteAdminOrderById(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) {
    return;
  }

  try {
    const staff = readStaffAuth(req);
    const result = await deleteAdminOrder({
      organizationPrisma: req.tenant!.organizationPrisma,
      staff,
      orderIdParam: req.params.orderId as string,
    });
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    sendControllerError(error, res, 'deleteAdminOrderById');
  }
}
