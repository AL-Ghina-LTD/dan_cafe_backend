import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';

import { AuthError } from '../errors';
import { hashRefreshToken } from '../refresh/generateRefreshToken';
import { parseRefreshTokenRaw } from '../refresh/parseRefreshToken';
import {
  lockRefreshTokenByHash,
  revokeRefreshTokenFamily,
} from '../refresh/refreshTokenRepository';

export interface LogoutCustomerSessionInput {
  organizationPrisma: OrganizationPrismaClient;
  authenticatedUserId: string;
  refreshTokenRaw: unknown;
  now?: Date;
}

export interface LogoutCustomerSessionResult {
  loggedOut: true;
  /** True when the session family was already revoked (idempotent logout). */
  alreadyRevoked: boolean;
}

/**
 * Revokes the refresh-token **family** for the presented refresh token.
 * Each OTP login creates a new family (one mobile session); other families/devices stay valid.
 */
export async function logoutCustomerSession(
  input: LogoutCustomerSessionInput,
): Promise<LogoutCustomerSessionResult> {
  const now = input.now ?? new Date();
  const rawRefreshToken = parseRefreshTokenRaw(input.refreshTokenRaw);
  const tokenHash = hashRefreshToken(rawRefreshToken);
  const prisma = input.organizationPrisma;

  return prisma.$transaction(async (tx) => {
    const row = await lockRefreshTokenByHash(tx, tokenHash);
    if (!row) {
      throw new AuthError(
        'AUTH_REFRESH_INVALID',
        401,
        'Refresh token is invalid',
      );
    }

    if (row.user_id !== input.authenticatedUserId) {
      throw new AuthError(
        'AUTH_REFRESH_SESSION_MISMATCH',
        403,
        'Refresh token does not belong to this session',
      );
    }

    if (row.revoked_at) {
      return { loggedOut: true, alreadyRevoked: true };
    }

    await revokeRefreshTokenFamily(tx, row.token_family_id, now);
    return { loggedOut: true, alreadyRevoked: false };
  });
}
