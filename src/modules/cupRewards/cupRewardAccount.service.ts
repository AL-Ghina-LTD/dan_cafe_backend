import type { Prisma } from '@prisma/client-organization';

export type CupRewardAccountRow = {
  customerUserId: string;
  currentProgress: number;
  availableFreeCups: number;
};

export async function ensureCustomerCupRewardAccount(
  tx: Prisma.TransactionClient,
  customerUserId: string,
): Promise<CupRewardAccountRow> {
  const existing = await tx.customerCupRewardAccount.findUnique({
    where: { customerUserId },
  });
  if (existing) {
    return existing;
  }

  try {
    return await tx.customerCupRewardAccount.create({
      data: { customerUserId },
    });
  } catch (error) {
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      (error as { code: string }).code === 'P2002'
    ) {
      const row = await tx.customerCupRewardAccount.findUnique({
        where: { customerUserId },
      });
      if (!row) throw error;
      return row;
    }
    throw error;
  }
}

/** Row lock via SELECT FOR UPDATE pattern (Prisma findUnique in tx). */
export async function lockCustomerCupRewardAccount(
  tx: Prisma.TransactionClient,
  customerUserId: string,
): Promise<CupRewardAccountRow> {
  await ensureCustomerCupRewardAccount(tx, customerUserId);
  const rows = await tx.$queryRaw<CupRewardAccountRow[]>`
    SELECT customer_user_id AS "customerUserId",
           current_progress AS "currentProgress",
           available_free_cups AS "availableFreeCups"
    FROM customer_cup_reward_accounts
    WHERE customer_user_id = ${customerUserId}::uuid
    FOR UPDATE
  `;
  const row = rows[0];
  if (!row) {
    throw new Error('Cup reward account missing after ensure');
  }
  return row;
}
