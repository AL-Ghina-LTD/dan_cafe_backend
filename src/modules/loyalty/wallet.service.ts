import type { Prisma } from '@prisma/client-organization';

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code: string }).code === 'P2002'
  );
}

/** Ensures wallet row exists; safe under concurrent first earn. */
export async function ensureCustomerLoyaltyWallet(
  tx: Prisma.TransactionClient,
  customerUserId: string,
): Promise<void> {
  const existing = await tx.customerLoyaltyWallet.findUnique({
    where: { customerUserId },
    select: { customerUserId: true },
  });
  if (existing) {
    return;
  }
  try {
    await tx.customerLoyaltyWallet.create({
      data: { customerUserId, pointsBalance: 0 },
    });
  } catch (error) {
    if (!isUniqueViolation(error)) {
      throw error;
    }
  }
}

/** Row lock wallet for atomic balance update. */
export async function lockCustomerLoyaltyWallet(
  tx: Prisma.TransactionClient,
  customerUserId: string,
): Promise<{ pointsBalance: number }> {
  const rows = await tx.$queryRaw<Array<{ points_balance: number }>>`
    SELECT points_balance
    FROM customer_loyalty_wallets
    WHERE customer_user_id = ${customerUserId}::uuid
    FOR UPDATE
  `;
  const row = rows[0];
  if (!row) {
    throw new Error('Loyalty wallet missing after ensure');
  }
  return { pointsBalance: row.points_balance };
}
