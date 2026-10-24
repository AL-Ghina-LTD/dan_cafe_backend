import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';
import { LoyaltyTransactionType } from '@prisma/client-organization';

export async function getOrderLoyaltyPointsEarned(
  organizationPrisma: OrganizationPrismaClient,
  orderId: string,
): Promise<number | null> {
  const row = await organizationPrisma.loyaltyTransaction.findFirst({
    where: {
      sourceOrderId: orderId,
      type: LoyaltyTransactionType.EARN,
    },
    select: { pointsDelta: true },
  });
  if (!row) {
    return null;
  }
  return row.pointsDelta;
}
