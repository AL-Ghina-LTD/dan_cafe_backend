import { randomUUID } from 'node:crypto';

import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';
import {
  OtpChallengePurpose,
  OtpDeliveryChannel,
  OrganizationUserStatus,
  RefreshTokenAuthMethod,
  type OrganizationUser,
} from '@prisma/client-organization';
import { Prisma } from '@prisma/client-organization';

import {
  lockDeveloperEntryForLogin,
  recordDeveloperLoginFailure,
  recordDeveloperLoginSuccess,
} from '../../developerOtp/developerOtpAccess';
import { verifyDeveloperOtp } from '../../developerOtp/developerOtpCode';
import { disconnectDeveloperSockets } from '../../developerOtp/disconnectDeveloperSockets';
import { AuthError } from '../errors';
import { signOrgAccessToken } from '../jwt/signOrgAccessToken';
import { verifyOtpCode } from '../otp/hash';
import { normalizeCustomerPhone, normalizeDeveloperPhone } from '../phone/customerPhone';
import { resolveDefaultPhoneRegion } from '../phone/phoneRegion';
import { generateRefreshTokenPair } from '../refresh/generateRefreshToken';
import { getRefreshTokenTtlMs } from '../refresh/refreshToken.config';
import { createCustomerMembershipForUser } from '../../membership/createCustomerMembership.service';
import { toCustomerPublicUser, type CustomerPublicUser } from './publicUser';

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const OTP_RE = /^\d{6}$/;
const CUSTOMER_ROLE_KEY = 'CUSTOMER';

function isPrismaUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code: string }).code === 'P2002'
  );
}

/** Row shape from `SELECT ... FOR UPDATE` on otp_challenges (ù18.5.4). */
type LockedOtpChallengeRow = {
  id: string;
  phone_e164: string;
  purpose: string;
  code_hash: string;
  expires_at: Date;
  consumed_at: Date | null;
  attempt_count: number;
  max_attempts: number;
  delivery_channel: string;
  developer_entry_id: string | null;
};

export interface VerifyCustomerOtpInput {
  organizationId: string;
  organizationSlug: string;
  organizationPrisma: OrganizationPrismaClient;
  challengeIdRaw: unknown;
  otpRaw: unknown;
  phoneRaw?: unknown;
  ipAddress: string | null;
  userAgent: string | null;
  now?: Date;
}

export interface VerifyCustomerOtpResult {
  flow: 'registration' | 'login';
  user: CustomerPublicUser;
  roles: string[];
  accessToken: string;
  refreshToken: string;
  accessTokenExpiresIn: number;
}

function parseChallengeId(raw: unknown): string {
  if (typeof raw !== 'string' || !raw.trim()) {
    throw new AuthError('VALIDATION_ERROR', 400, 'challengeId is required');
  }
  const id = raw.trim();
  if (!UUID_RE.test(id)) {
    throw new AuthError('VALIDATION_ERROR', 400, 'challengeId must be a valid UUID');
  }
  return id;
}

function parseOtp(raw: unknown): string {
  if (typeof raw !== 'string' || !raw.trim()) {
    throw new AuthError('VALIDATION_ERROR', 400, 'otp is required');
  }
  const otp = raw.trim();
  if (!OTP_RE.test(otp)) {
    throw new AuthError('VALIDATION_ERROR', 400, 'otp must be a 6-digit code');
  }
  return otp;
}

function optionalPhoneMatch(
  phoneRaw: unknown,
  challengePhoneE164: string,
  organizationSlug: string,
): void {
  if (phoneRaw === undefined || phoneRaw === null || phoneRaw === '') {
    return;
  }
  if (typeof phoneRaw !== 'string') {
    throw new AuthError('VALIDATION_ERROR', 400, 'phone must be a string');
  }
  const defaultRegion = resolveDefaultPhoneRegion(organizationSlug);
  const normalized =
    normalizeCustomerPhone(phoneRaw, defaultRegion) ??
    normalizeDeveloperPhone(phoneRaw, defaultRegion);
  if (!normalized || normalized !== challengePhoneE164) {
    throw new AuthError(
      'AUTH_PHONE_MISMATCH',
      400,
      'Phone number does not match this verification challenge',
    );
  }
}

async function lockOtpChallenge(
  tx: Prisma.TransactionClient,
  challengeId: string,
): Promise<LockedOtpChallengeRow | null> {
  const rows = await tx.$queryRaw<LockedOtpChallengeRow[]>(Prisma.sql`
    SELECT
      id,
      phone_e164,
      purpose,
      code_hash,
      expires_at,
      consumed_at,
      attempt_count,
      max_attempts,
      delivery_channel,
      developer_entry_id
    FROM otp_challenges
    WHERE id = ${challengeId}::uuid
    FOR UPDATE
  `);
  return rows[0] ?? null;
}

function assertChallengeVerifiable(
  challenge: LockedOtpChallengeRow,
  now: Date,
): void {
  if (challenge.purpose !== OtpChallengePurpose.LOGIN) {
    throw new AuthError('AUTH_CHALLENGE_NOT_FOUND', 404, 'Verification challenge not found');
  }
  if (challenge.consumed_at) {
    throw new AuthError(
      'AUTH_OTP_ALREADY_USED',
      400,
      'This verification code has already been used',
    );
  }
  if (challenge.expires_at.getTime() <= now.getTime()) {
    throw new AuthError('AUTH_OTP_EXPIRED', 400, 'Verification code has expired');
  }
  if (challenge.attempt_count >= challenge.max_attempts) {
    throw new AuthError(
      'AUTH_OTP_MAX_ATTEMPTS',
      429,
      'Too many failed attempts for this verification code',
    );
  }
}

function isUserLocked(user: OrganizationUser, now: Date): boolean {
  if (user.status === OrganizationUserStatus.LOCKED) {
    return true;
  }
  if (user.passwordLockedUntil && user.passwordLockedUntil.getTime() > now.getTime()) {
    return true;
  }
  return false;
}

async function loadRoleKeysForUser(
  tx: Prisma.TransactionClient,
  userId: string,
): Promise<string[]> {
  const rows = await tx.userRole.findMany({
    where: { userId },
    include: { role: { select: { key: true } } },
  });
  return rows.map((row) => row.role.key);
}

async function ensureCustomerRoleOnUser(
  tx: Prisma.TransactionClient,
  userId: string,
  roleKeys: string[],
): Promise<string[]> {
  if (roleKeys.includes(CUSTOMER_ROLE_KEY)) {
    return roleKeys;
  }
  throw new AuthError(
    'AUTH_CUSTOMER_ACCESS_DENIED',
    403,
    'This phone number is not registered for customer access',
  );
}

async function getCustomerRoleId(tx: Prisma.TransactionClient): Promise<string> {
  const role = await tx.role.findUnique({
    where: { key: CUSTOMER_ROLE_KEY },
    select: { id: true },
  });
  if (!role) {
    throw new AuthError(
      'INTERNAL_ERROR',
      500,
      'Customer role is not configured for this organization',
    );
  }
  return role.id;
}

async function resolveUserAfterVerifiedOtp(
  tx: Prisma.TransactionClient,
  phoneE164: string,
  now: Date,
  isDeveloperLogin: boolean,
): Promise<{ user: OrganizationUser; flow: 'registration' | 'login'; roles: string[] }> {
  const existingIncludingDeleted = await tx.organizationUser.findFirst({
    where: { phoneE164 },
    orderBy: { createdAt: 'desc' },
  });

  if (existingIncludingDeleted?.deletedAt) {
    throw new AuthError(
      'AUTH_ACCOUNT_NOT_AVAILABLE',
      403,
      'This account is not available',
    );
  }

  if (!existingIncludingDeleted) {
    const customerRoleId = await getCustomerRoleId(tx);
    try {
      const user = await tx.organizationUser.create({
        data: {
          phoneE164,
          status: OrganizationUserStatus.ACTIVE,
          phoneVerifiedAt: now,
          isDeveloperAccount: isDeveloperLogin,
        },
      });
      await tx.userRole.create({
        data: {
          userId: user.id,
          roleId: customerRoleId,
        },
      });
      await createCustomerMembershipForUser(tx, user.id, now);
      return { user, flow: 'registration', roles: [CUSTOMER_ROLE_KEY] };
    } catch (error) {
      if (isPrismaUniqueViolation(error)) {
        const raced = await tx.organizationUser.findFirst({
          where: { phoneE164, deletedAt: null },
        });
        if (!raced) {
          throw new AuthError(
            'AUTH_PHONE_ALREADY_REGISTERED',
            409,
            'An account with this phone number already exists',
          );
        }
        return finalizeExistingCustomerLogin(tx, raced, now, isDeveloperLogin);
      }
      throw error;
    }
  }

  return finalizeExistingCustomerLogin(tx, existingIncludingDeleted, now, isDeveloperLogin);
}

async function finalizeExistingCustomerLogin(
  tx: Prisma.TransactionClient,
  user: OrganizationUser,
  now: Date,
  isDeveloperLogin: boolean,
): Promise<{ user: OrganizationUser; flow: 'login'; roles: string[] }> {
  // A fixed code must never open a real account, and an SMS must never open a developer account.
  if (user.isDeveloperAccount !== isDeveloperLogin) {
    throw new AuthError('AUTH_ACCOUNT_NOT_AVAILABLE', 403, 'This account is not available');
  }
  if (user.status === OrganizationUserStatus.DISABLED) {
    throw new AuthError('AUTH_ACCOUNT_DISABLED', 403, 'This account has been disabled');
  }
  if (isUserLocked(user, now)) {
    throw new AuthError('AUTH_ACCOUNT_LOCKED', 403, 'This account is locked');
  }

  let roleKeys = await loadRoleKeysForUser(tx, user.id);
  roleKeys = await ensureCustomerRoleOnUser(tx, user.id, roleKeys);
  if (isDeveloperLogin && roleKeys.length !== 1) {
    throw new AuthError('AUTH_ACCOUNT_NOT_AVAILABLE', 403, 'This account is not available');
  }

  const nextStatus =
    user.status === OrganizationUserStatus.PENDING_VERIFICATION
      ? OrganizationUserStatus.ACTIVE
      : user.status;

  const updated = await tx.organizationUser.update({
    where: { id: user.id },
    data: {
      status: nextStatus,
      phoneVerifiedAt: now,
      lastLoginAt: now,
    },
  });

  return { user: updated, flow: 'login', roles: roleKeys };
}

export async function verifyCustomerOtp(
  input: VerifyCustomerOtpInput,
): Promise<VerifyCustomerOtpResult> {
  const now = input.now ?? new Date();
  const challengeId = parseChallengeId(input.challengeIdRaw);
  const otp = parseOtp(input.otpRaw);
  const prisma = input.organizationPrisma;

  const { rawToken: refreshToken, tokenHash } = generateRefreshTokenPair();
  const tokenFamilyId = randomUUID();
  const refreshExpiresAt = new Date(now.getTime() + getRefreshTokenTtlMs());

  const txResult = await prisma.$transaction(async (tx) => {
    const challenge = await lockOtpChallenge(tx, challengeId);
    if (!challenge) {
      throw new AuthError('AUTH_CHALLENGE_NOT_FOUND', 404, 'Verification challenge not found');
    }

    optionalPhoneMatch(
      input.phoneRaw,
      challenge.phone_e164,
      input.organizationSlug,
    );

    assertChallengeVerifiable(challenge, now);

    const isDeveloperLogin = challenge.delivery_channel === OtpDeliveryChannel.DEVELOPER;
    const entry = isDeveloperLogin
      ? await lockDeveloperEntryForLogin(tx, challenge.developer_entry_id, challenge.phone_e164)
      : null;
    const otpValid = entry
      ? verifyDeveloperOtp(entry.id, otp, entry.otpHash)
      : verifyOtpCode(otp, challenge.code_hash);
    if (!otpValid) {
      const failure = entry
        ? await recordDeveloperLoginFailure(tx, entry, now, input.ipAddress)
        : null;
      const nextAttempts = challenge.attempt_count + 1;
      await tx.otpChallenge.update({
        where: { id: challenge.id },
        data: {
          attemptCount: nextAttempts,
          lastAttemptAt: now,
          ...(failure?.locked && { consumedAt: now }),
        },
      });
      // Return instead of throwing: a throw would roll back the attempt count.
      return { valid: false as const, revokedUserIds: failure?.revokedUserIds ?? [] };
    }

    await tx.otpChallenge.update({
      where: { id: challenge.id },
      data: { consumedAt: now },
    });

    const { user, flow, roles } = await resolveUserAfterVerifiedOtp(
      tx,
      challenge.phone_e164,
      now,
      isDeveloperLogin,
    );
    if (entry) {
      await recordDeveloperLoginSuccess(tx, entry, now, input.ipAddress);
    }

    await tx.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash,
        tokenFamilyId,
        expiresAt: refreshExpiresAt,
        authMethod: RefreshTokenAuthMethod.OTP,
        ipAddress: input.ipAddress ?? undefined,
        userAgent: input.userAgent ?? undefined,
      },
    });

    return { valid: true as const, user, flow, roles };
  });

  if (!txResult.valid) {
    disconnectDeveloperSockets(input.organizationId, txResult.revokedUserIds);
    throw new AuthError('AUTH_OTP_INVALID', 401, 'Invalid verification code');
  }

  const { accessToken, accessTokenExpiresIn } = signOrgAccessToken({
    userId: txResult.user.id,
    organizationId: input.organizationId,
    organizationSlug: input.organizationSlug,
    roles: txResult.roles,
  });

  return {
    flow: txResult.flow,
    user: toCustomerPublicUser(txResult.user),
    roles: txResult.roles,
    accessToken,
    refreshToken,
    accessTokenExpiresIn,
  };
}
