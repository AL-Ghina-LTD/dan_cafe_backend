import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';

import type { OrderDetailRow } from '../orderDto';
import { ensureBranchAcceptanceDeadline } from './ensureBranchAcceptanceDeadline';
import { lockOrderForUpdateById } from './lockOrderForUpdate';

export async function loadOrderDetailWithDeadlineEnforcement(input: {
  organizationPrisma: OrganizationPrismaClient;
  orderId: string;
  now: Date;
}): Promise<OrderDetailRow> {
  return input.organizationPrisma.$transaction(async (tx) => {
    let order = await lockOrderForUpdateById(tx, input.orderId);
    order = await ensureBranchAcceptanceDeadline(tx, order, input.now);
    return order;
  });
}
