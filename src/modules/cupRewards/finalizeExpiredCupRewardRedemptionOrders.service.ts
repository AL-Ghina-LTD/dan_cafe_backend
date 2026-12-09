import {
  BranchAcceptanceStatus,
  OrderStatus,
  PaymentStatus,
  type Prisma,
} from '@prisma/client-organization';

import { ensureBranchAcceptanceDeadline } from '../orders/lifecycle/ensureBranchAcceptanceDeadline';
import { lockOrderForUpdateById } from '../orders/lifecycle/lockOrderForUpdate';

/**
 * Lazy branch-timeout finalization for cup-redemption orders past intake deadline.
 * Must run before cup-account row locks to preserve order-then-account lock ordering.
 */
export async function finalizeExpiredCupRewardRedemptionOrders(
  tx: Prisma.TransactionClient,
  customerUserId: string,
  now: Date,
): Promise<void> {
  const expiredOrders = await tx.order.findMany({
    where: {
      customerUserId,
      cupRewardUsed: true,
      cupRewardRestoredAt: null,
      cupRewardGrantId: { not: null },
      paymentStatus: PaymentStatus.PAID,
      status: OrderStatus.PENDING,
      branchAcceptanceStatus: BranchAcceptanceStatus.AWAITING_RESPONSE,
      branchResponseDeadlineAt: { lte: now },
    },
    select: { id: true },
    orderBy: { id: 'asc' },
  });

  for (const row of expiredOrders) {
    const locked = await lockOrderForUpdateById(tx, row.id);
    await ensureBranchAcceptanceDeadline(tx, locked, now);
  }
}