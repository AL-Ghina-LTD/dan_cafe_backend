import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';

import type { StaffAuthorizationContext } from '../../../middleware/authorization/loadStaffAuthorization';
import { hasOrganizationAdminRole } from '../../auth/roles/organizationRoleKeys';
import { OrderError } from '../errors';
import { parseOrderIdParam } from '../parseOrderId';
import { lockOrderForUpdateById } from '../lifecycle/lockOrderForUpdate';
import {
  undoOrderCupRewardEffectsForDeletion,
  undoOrderLoyaltyEffectsForDeletion,
} from './undoOrderFinancialEffectsForDeletion';

export type AdminOrderDeleteResult = {
  orderId: string;
  orderNumber: string;
};

/**
 * Permanently deletes an order and dependent rows (items, status events, cancellation request).
 * Reverses loyalty and cup-reward ledger effects first. Does not emit socket/FCM events.
 *
 * Note: removes the order from historical branch sales aggregates; not a soft delete.
 */
export async function deleteAdminOrder(input: {
  organizationPrisma: OrganizationPrismaClient;
  staff: StaffAuthorizationContext;
  orderIdParam: string;
}): Promise<AdminOrderDeleteResult> {
  if (!hasOrganizationAdminRole(input.staff.roles)) {
    throw new OrderError(
      'ORDER_FORBIDDEN',
      403,
      'Only organization administrators can delete orders',
    );
  }

  const orderId = parseOrderIdParam(input.orderIdParam);

  return input.organizationPrisma.$transaction(async (tx) => {
    const order = await lockOrderForUpdateById(tx, orderId);
    const orderNumber = order.orderNumber;

    await undoOrderLoyaltyEffectsForDeletion(tx, order);
    await undoOrderCupRewardEffectsForDeletion(tx, order);

    if (order.cupRewardGrantId) {
      await tx.order.update({
        where: { id: order.id },
        data: { cupRewardGrantId: null },
      });
    }

    const deleted = await tx.order.deleteMany({ where: { id: order.id } });
    if (deleted.count !== 1) {
      throw new OrderError('ORDER_NOT_FOUND', 404, 'Order not found');
    }

    return { orderId, orderNumber };
  });
}
