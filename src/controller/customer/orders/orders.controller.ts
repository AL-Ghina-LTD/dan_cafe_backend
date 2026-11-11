import type { Request, Response } from 'express';

import { AuthError } from '../../../modules/auth/errors';
import { readIdempotencyKeyHeader } from '../../../modules/orders/idempotency';
import { createCustomerOrder } from '../../../modules/orders/customer/createOrder.service';
import { getCustomerOrder } from '../../../modules/orders/customer/getOrder.service';
import { listCustomerOrders } from '../../../modules/orders/customer/listOrders.service';
import { cancelCustomerOrderDirect } from '../../../modules/orders/lifecycle/customerDirectCancelOrder.service';
import { createCustomerOrderCancellationRequest } from '../../../modules/orders/lifecycle/createCancellationRequest.service';
import { sendControllerError } from '../../../middleware/error/controllerError';
import type { CreateOrderBody } from '../../../schema/orders/orders.schema';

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

function readCustomerAuth(req: Request): { userId: string } {
  if (!req.customerAuth) {
    throw new AuthError('AUTH_CUSTOMER_ACCESS_DENIED', 403, 'Customer authorization is required');
  }
  return req.customerAuth;
}

export async function postCustomerOrder(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) {
    return;
  }

  try {
    const customer = readCustomerAuth(req);
    const body = req.body as CreateOrderBody;
    const idempotencyKey = readIdempotencyKeyHeader(req.headers['idempotency-key']);

    const result = await createCustomerOrder({
      organizationPrisma: req.tenant!.organizationPrisma,
      organizationId: req.tenant!.organizationId,
      customerUserId: customer.userId,
      idempotencyKey,
      branchId: body.branchId,
      pickupAt: body.pickupAt,
      items: body.items,
      customerNote: body.customerNote,
      loyaltyPointsToRedeem: body.loyaltyPointsToRedeem,
      useCupReward: body.useCupReward,
    });

    res.status(result.created ? 201 : 200).json({ success: true, data: result.order });
  } catch (error) {
    sendControllerError(error, res, 'postCustomerOrder');
  }
}

export async function getCustomerOrders(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) {
    return;
  }

  try {
    const customer = readCustomerAuth(req);
    const query = req.query as { page?: number; limit?: number; filter?: string };

    const result = await listCustomerOrders({
      organizationPrisma: req.tenant!.organizationPrisma,
      customerUserId: customer.userId,
      page: query.page,
      limit: query.limit,
      filter: query.filter,
    });

    res.status(200).json({ success: true, data: result });
  } catch (error) {
    sendControllerError(error, res, 'getCustomerOrders');
  }
}

export async function getCustomerOrderById(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) {
    return;
  }

  try {
    const customer = readCustomerAuth(req);
    const orderId = req.params.orderId as string;

    const order = await getCustomerOrder({
      organizationPrisma: req.tenant!.organizationPrisma,
      organizationId: req.tenant!.organizationId,
      customerUserId: customer.userId,
      orderIdParam: orderId,
    });

    res.status(200).json({ success: true, data: order });
  } catch (error) {
    sendControllerError(error, res, 'getCustomerOrderById');
  }
}

export async function postCustomerOrderCancel(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) {
    return;
  }

  try {
    const customer = readCustomerAuth(req);
    const body = req.body as { reason?: string | null };
    const result = await cancelCustomerOrderDirect({
      organizationPrisma: req.tenant!.organizationPrisma,
      organizationId: req.tenant!.organizationId,
      customerUserId: customer.userId,
      orderIdParam: req.params.orderId as string,
      reason: body.reason,
    });
    res.status(200).json({ success: true, data: result.order });
  } catch (error) {
    sendControllerError(error, res, 'postCustomerOrderCancel');
  }
}

export async function postCustomerOrderCancellationRequest(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) {
    return;
  }

  try {
    const customer = readCustomerAuth(req);
    const body = req.body as { reason?: string | null };
    const result = await createCustomerOrderCancellationRequest({
      organizationPrisma: req.tenant!.organizationPrisma,
      organizationId: req.tenant!.organizationId,
      customerUserId: customer.userId,
      orderIdParam: req.params.orderId as string,
      reason: body.reason,
    });
    res.status(result.created ? 201 : 200).json({ success: true, data: result.order });
  } catch (error) {
    sendControllerError(error, res, 'postCustomerOrderCancellationRequest');
  }
}
