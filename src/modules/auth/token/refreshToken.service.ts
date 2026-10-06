import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';
import { AuthError } from '../errors';
import { signOrgAccessToken } from '../jwt/signOrgAccessToken';
import { assertOrgSessionUserForRefresh } from '../session/assertOrgSessionUserForRefresh';
import { generateRefreshTokenPair, hashRefreshToken } from '../refresh/generateRefreshToken';
import { parseRefreshTokenRaw } from '../refresh/parseRefreshToken';
import { getRefreshTokenTtlMs } from '../refresh/refreshToken.config';
import {
  lockRefreshTokenByHash,
  revokeRefreshTokenFamily,
} from '../refresh/refreshTokenRepository';

export interface RefreshAccessTokenInput {
  organizationId: string;
  organizationSlug: string;
  organizationPrisma: OrganizationPrismaClient;
  refreshTokenRaw: unknown;
  ipAddress: string | null;
  userAgent: string | null;
  now?: Date;
}

export interface RefreshAccessTokenResult {
  accessToken: string;
  refreshToken: string;
  accessTokenExpiresIn: number;
}

export async function refreshAccessToken(
  input: RefreshAccessTokenInput,
): Promise<RefreshAccessTokenResult> {
  const now = input.now ?? new Date();
  const rawRefreshToken = parseRefreshTokenRaw(input.refreshTokenRaw);
  const tokenHash = hashRefreshToken(rawRefreshToken);
  const prisma = input.organizationPrisma;

  const { rawToken: newRawRefreshToken, tokenHash: newTokenHash } =
    generateRefreshTokenPair();
  const newExpiresAt = new Date(now.getTime() + getRefreshTokenTtlMs());

  const txResult = await prisma.$transaction(async (tx) => {
    const row = await lockRefreshTokenByHash(tx, tokenHash);
    if (!row) {
      throw new AuthError(
        'AUTH_REFRESH_INVALID',
        401,
        'Refresh token is invalid',
      );
    }

    if (row.consumed_at) {
      await revokeRefreshTokenFamily(tx, row.token_family_id, now);
      throw new AuthError(
        'AUTH_REFRESH_REUSED',
        401,
        'Refresh token has already been used; please sign in again',
      );
    }

    if (row.revoked_at) {
      throw new AuthError(
        'AUTH_REFRESH_REVOKED',
        401,
        'Refresh token is no longer valid',
      );
    }

    if (row.expires_at.getTime() <= now.getTime()) {
      throw new AuthError(
        'AUTH_REFRESH_EXPIRED',
        401,
        'Refresh token has expired',
      );
    }

    const { roles } = await assertOrgSessionUserForRefresh(
      tx,
      row.user_id,
      row.auth_method,
      now,
    );

    const newRefreshRow = await tx.refreshToken.create({
      data: {
        userId: row.user_id,
        tokenHash: newTokenHash,
        tokenFamilyId: row.token_family_id,
        expiresAt: newExpiresAt,
        authMethod: row.auth_method,
        ipAddress: input.ipAddress ?? undefined,
        userAgent: input.userAgent ?? undefined,
      },
      select: { id: true },
    });

    await tx.refreshToken.update({
      where: { id: row.id },
      data: {
        consumedAt: now,
        lastUsedAt: now,
        replacedByTokenId: newRefreshRow.id,
      },
    });

    return { userId: row.user_id, roles };
  });

  const { accessToken, accessTokenExpiresIn } = signOrgAccessToken({
    userId: txResult.userId,
    organizationId: input.organizationId,
    organizationSlug: input.organizationSlug,
    roles: txResult.roles,
  });

  return {
    accessToken,
    refreshToken: newRawRefreshToken,
    accessTokenExpiresIn,
  };
}
