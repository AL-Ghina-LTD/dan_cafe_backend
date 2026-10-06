import { randomUUID } from 'node:crypto';

import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';
import {
  OrganizationUserStatus,
  RefreshTokenAuthMethod,
} from '@prisma/client-organization';
import type { Prisma } from '@prisma/client-organization';

import { normalizeEmail } from '../email/normalizeEmail';
import { AuthError } from '../errors';
import { signOrgAccessToken } from '../jwt/signOrgAccessToken';
import {
  MAX_FAILED_PASSWORD_ATTEMPTS,
  PASSWORD_LOCKOUT_MS,
} from '../password/password.config';
import { verifyPassword } from '../password/password.service';
import { hasStaffRole } from '../roles/organizationRoleKeys';
import { generateRefreshTokenPair } from '../refresh/generateRefreshToken';
import { getRefreshTokenTtlMs } from '../refresh/refreshToken.config';
import { isUserAccountLocked, loadRoleKeysForUser } from '../session/userSessionHelpers';
import { toStaffPublicUser, type StaffPublicUser } from './staffPublicUser';

const INVALID_CREDENTIALS = new AuthError(
  'AUTH_INVALID_CREDENTIALS',
  401,
  'Invalid email or password',
);

export interface StaffLoginInput {
  organizationId: string;
  organizationSlug: string;
  organizationPrisma: OrganizationPrismaClient;
  /** Validated/normalized by Joi on HTTP routes; normalizeEmail remains for case/trim. */
  email: string;
  password: string;
  ipAddress: string | null;
  userAgent: string | null;
  now?: Date;
}

export interface StaffLoginResult {
  user: StaffPublicUser;
  roles: string[];
  accessToken: string;
  refreshToken: string;
  accessTokenExpiresIn: number;
}

export async function staffLogin(input: StaffLoginInput): Promise<StaffLoginResult> {
  const now = input.now ?? new Date();
  const email = normalizeEmail(input.email);
  const password = input.password;
  const prisma = input.organizationPrisma;

  const { rawToken: refreshToken, tokenHash } = generateRefreshTokenPair();
  const tokenFamilyId = randomUUID();
  const refreshExpiresAt = new Date(now.getTime() + getRefreshTokenTtlMs());

  const txResult = await prisma.$transaction(async (tx) => {
    const user = await tx.organizationUser.findFirst({
      where: {
        email: { equals: email, mode: 'insensitive' },
        deletedAt: null,
      },
    });

    if (
      !user ||
      user.status !== OrganizationUserStatus.ACTIVE ||
      isUserAccountLocked(user, now) ||
      !user.passwordHash
    ) {
      if (user && user.passwordHash && user.status === OrganizationUserStatus.ACTIVE) {
        await registerFailedPasswordAttempt(tx, user.id, user.failedPasswordAttempts, now);
      }
      throw INVALID_CREDENTIALS;
    }

    const roles = await loadRoleKeysForUser(tx, user.id);
    if (!hasStaffRole(roles)) {
      throw INVALID_CREDENTIALS;
    }

    const passwordValid = await verifyPassword(password, user.passwordHash);
    if (!passwordValid) {
      await registerFailedPasswordAttempt(tx, user.id, user.failedPasswordAttempts, now);
      throw INVALID_CREDENTIALS;
    }

    await tx.organizationUser.update({
      where: { id: user.id },
      data: {
        failedPasswordAttempts: 0,
        passwordLockedUntil: null,
        lastLoginAt: now,
      },
    });

    await tx.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash,
        tokenFamilyId,
        expiresAt: refreshExpiresAt,
        authMethod: RefreshTokenAuthMethod.PASSWORD,
        ipAddress: input.ipAddress ?? undefined,
        userAgent: input.userAgent ?? undefined,
      },
    });

    return { user, roles };
  });

  const { accessToken, accessTokenExpiresIn } = signOrgAccessToken({
    userId: txResult.user.id,
    organizationId: input.organizationId,
    organizationSlug: input.organizationSlug,
    roles: txResult.roles,
  });

  return {
    user: toStaffPublicUser(txResult.user),
    roles: txResult.roles,
    accessToken,
    refreshToken,
    accessTokenExpiresIn,
  };
}

async function registerFailedPasswordAttempt(
  tx: Prisma.TransactionClient,
  userId: string,
  currentAttempts: number,
  now: Date,
): Promise<void> {
  const nextAttempts = currentAttempts + 1;
  const data: {
    failedPasswordAttempts: number;
    passwordLockedUntil?: Date;
    status?: OrganizationUserStatus;
  } = {
    failedPasswordAttempts: nextAttempts,
  };

  if (nextAttempts >= MAX_FAILED_PASSWORD_ATTEMPTS) {
    data.passwordLockedUntil = new Date(now.getTime() + PASSWORD_LOCKOUT_MS);
    data.failedPasswordAttempts = 0;
  }

  await tx.organizationUser.update({
    where: { id: userId },
    data,
  });
}
