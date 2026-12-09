import {
  BranchAcceptanceStatus,
  CupRewardGrantStatus,
  OrderStatus,
  type Prisma,
} from '@prisma/client-organization';

import { countAvailableCupRewardGrants } from './cupRewardGrant.service';

const CUP_EARN_INACTIVE_ORDER_STATUSES: OrderStatus[] = [
  OrderStatus.COMPLETED,
  OrderStatus.CANCELLED,
];

/** Branch-accepted or in-kitchen pickup path — redemption is in active fulfillment. */
const CUP_REDEMPTION_FULFILLMENT_STATUSES: OrderStatus[] = [
  OrderStatus.CONFIRMED,
  OrderStatus.PREPARING,
  OrderStatus.READY,
];

/**
 * Cup stamp earning is paused while the customer holds any unredeemed reward
 * or has a cup-reward redemption on an order still in active fulfillment.
 *
 * Expired branch-response PENDING cup orders are finalized via
 * {@link finalizeExpiredCupRewardRedemptionOrders} before this check runs.
 */
export async function isCustomerCupRewardEarningPaused(
  tx: Prisma.TransactionClient,
  customerUserId: string,
): Promise<boolean> {
  const availableGrants = await countAvailableCupRewardGrants(tx, customerUserId);
  if (availableGrants > 0) {
    return true;
  }

  return hasActiveCupRewardRedemptionInFlight(tx, customerUserId);
}

async function hasActiveCupRewardRedemptionInFlight(
  tx: Prisma.TransactionClient,
  customerUserId: string,
): Promise<boolean> {
  const now = new Date();
  const candidates = await tx.order.findMany({
    where: {
      customerUserId,
      cupRewardUsed: true,
      cupRewardRestoredAt: null,
      cupRewardGrantId: { not: null },
      status: { notIn: CUP_EARN_INACTIVE_ORDER_STATUSES },
      OR: [
        { status: { in: CUP_REDEMPTION_FULFILLMENT_STATUSES } },
        {
          status: OrderStatus.PENDING,
          branchAcceptanceStatus: BranchAcceptanceStatus.ACCEPTED,
        },
        {
          status: OrderStatus.PENDING,
          branchAcceptanceStatus: BranchAcceptanceStatus.AWAITING_RESPONSE,
          branchResponseDeadlineAt: { gt: now },
        },
      ],
    },
    select: { id: true, cupRewardGrantId: true },
    take: 10,
  });

  for (const order of candidates) {
    if (!order.cupRewardGrantId) {
      continue;
    }
    const grant = await tx.cupRewardGrant.findFirst({
      where: {
        id: order.cupRewardGrantId,
        customerUserId,
        status: CupRewardGrantStatus.REDEEMED,
        redeemedOrderId: order.id,
      },
      select: { id: true },
    });
    if (grant) {
      return true;
    }
  }

  return false;
}

export async function clearInvalidCupProgressWhilePaused(
  tx: Prisma.TransactionClient,
  account: { customerUserId: string; currentProgress: number },
): Promise<number> {
  if (account.currentProgress <= 0) {
    return 0;
  }

  await tx.customerCupRewardAccount.update({
    where: { customerUserId: account.customerUserId },
    data: { currentProgress: 0 },
  });

  return 0;
}