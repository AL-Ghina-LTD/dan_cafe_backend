import { Prisma } from '@prisma/client-organization';
import type { Prisma as PrismaNamespace } from '@prisma/client-organization';

import type { RefreshTokenAuthMethod } from '@prisma/client-organization';

export type LockedRefreshTokenRow = {
  id: string;
  user_id: string;
  token_family_id: string;
  expires_at: Date;
  revoked_at: Date | null;
  consumed_at: Date | null;
  auth_method: RefreshTokenAuthMethod;
};

export async function lockRefreshTokenByHash(
  tx: PrismaNamespace.TransactionClient,
  tokenHash: string,
): Promise<LockedRefreshTokenRow | null> {
  const rows = await tx.$queryRaw<LockedRefreshTokenRow[]>(Prisma.sql`
    SELECT
      id,
      user_id,
      token_family_id,
      expires_at,
      revoked_at,
      consumed_at,
      auth_method
    FROM refresh_tokens
    WHERE token_hash = ${tokenHash}
    FOR UPDATE
  `);
  return rows[0] ?? null;
}

export async function revokeRefreshTokenFamily(
  tx: PrismaNamespace.TransactionClient,
  tokenFamilyId: string,
  now: Date,
): Promise<number> {
  const result = await tx.refreshToken.updateMany({
    where: {
      tokenFamilyId,
      revokedAt: null,
    },
    data: { revokedAt: now },
  });
  return result.count;
}
