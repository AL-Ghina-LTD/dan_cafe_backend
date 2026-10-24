import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';
import { LoyaltyTransactionType } from '@prisma/client-organization';

export type CustomerLoyaltyTransactionPublic = {
  id: string;
  type: string;
  pointsDelta: number;
  balanceAfter: number;
  orderNumber: string | null;
  createdAt: string;
};

export type CustomerLoyaltyTransactionListPublic = {
  items: CustomerLoyaltyTransactionPublic[];
  page: number;
  limit: number;
  total: number;
};

export async function listCustomerLoyaltyTransactions(input: {
  organizationPrisma: OrganizationPrismaClient;
  customerUserId: string;
  page?: number;
  limit?: number;
}): Promise<CustomerLoyaltyTransactionListPublic> {
  const page = Math.max(1, input.page ?? 1);
  const limit = Math.min(100, Math.max(1, input.limit ?? 20));
  const skip = (page - 1) * limit;

  const where = {
    customerUserId: input.customerUserId,
    type: LoyaltyTransactionType.EARN,
  };

  const [total, rows] = await Promise.all([
    input.organizationPrisma.loyaltyTransaction.count({ where }),
    input.organizationPrisma.loyaltyTransaction.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip,
      take: limit,
      include: {
        sourceOrder: { select: { orderNumber: true } },
      },
    }),
  ]);

  return {
    items: rows.map((row) => ({
      id: row.id,
      type: row.type,
      pointsDelta: row.pointsDelta,
      balanceAfter: row.balanceAfter,
      orderNumber: row.sourceOrder?.orderNumber ?? null,
      createdAt: row.createdAt.toISOString(),
    })),
    page,
    limit,
    total,
  };
}
