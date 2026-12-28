import {
  OtpDeliveryChannel,
  Prisma,
  type DeveloperOtpEntry,
} from '@prisma/client-organization';

import { AuthError } from '../auth/errors';
import { maskPhoneE164 } from '../membership/maskPhone';
import { DEVELOPER_OTP_MAX_FAILED_ATTEMPTS, isDeveloperOtpAvailable } from './config';

type Tx = Prisma.TransactionClient;

export type DeveloperOtpAuditAction =
  | 'FEATURE_ENABLED'
  | 'FEATURE_DISABLED'
  | 'ENTRY_CREATED'
  | 'ENTRY_UPDATED'
  | 'ENTRY_ENABLED'
  | 'ENTRY_DISABLED'
  | 'ENTRY_DELETED'
  | 'OTP_CHANGED'
  | 'LOGIN_SUCCEEDED'
  | 'LOGIN_FAILED'
  | 'ENTRY_LOCKED';

const SETTINGS_KEY = 'default';

/** Never pass a code here: audits hold only the action, a masked phone, and who did it. */
export async function writeDeveloperOtpAudit(
  tx: Tx,
  input: {
    action: DeveloperOtpAuditAction;
    entry?: Pick<DeveloperOtpEntry, 'id' | 'phoneE164' | 'label'>;
    actorUserId?: string;
    ipAddress: string | null;
  },
): Promise<void> {
  await tx.developerOtpAudit.create({
    data: {
      action: input.action,
      entryId: input.entry?.id,
      phoneMasked: maskPhoneE164(input.entry?.phoneE164),
      label: input.entry?.label,
      actorUserId: input.actorUserId,
      ipAddress: input.ipAddress ?? undefined,
    },
  });
}

/** True only when the server flag, the ERP switch, and this exact number are all on. */
export async function isDeveloperPhoneEnabled(tx: Tx, phoneE164: string | null): Promise<boolean> {
  if (!phoneE164 || !isDeveloperOtpAvailable()) {
    return false;
  }
  const settings = await tx.developerOtpSettings.findUnique({
    where: { singletonKey: SETTINGS_KEY },
  });
  if (!settings?.enabled) {
    return false;
  }
  const entry = await tx.developerOtpEntry.findUnique({ where: { phoneE164 } });
  return entry?.isActive === true;
}

/**
 * Access tokens outlive revocation by up to 15 minutes, which is too long for a fixed code.
 * Developer accounts therefore also need a refresh token that has not been revoked.
 */
export async function isDeveloperSessionAllowed(
  tx: Tx,
  user: { id: string; phoneE164: string | null },
  now: Date,
): Promise<boolean> {
  if (!(await isDeveloperPhoneEnabled(tx, user.phoneE164))) {
    return false;
  }
  const session = await tx.refreshToken.findFirst({
    where: { userId: user.id, revokedAt: null, expiresAt: { gt: now } },
    select: { id: true },
  });
  return session !== null;
}

/** Cancels unused codes. Without an entry, cancels every developer challenge. */
export async function cancelDeveloperChallenges(
  tx: Tx,
  now: Date,
  phonesE164?: string[],
): Promise<void> {
  await tx.otpChallenge.updateMany({
    where: {
      consumedAt: null,
      ...(phonesE164
        ? { phoneE164: { in: phonesE164 } }
        : { deliveryChannel: OtpDeliveryChannel.DEVELOPER }),
    },
    data: { consumedAt: now },
  });
}

/** Revokes refresh tokens of developer accounts only; returns the affected user ids. */
export async function revokeDeveloperSessions(
  tx: Tx,
  now: Date,
  phoneE164?: string,
): Promise<string[]> {
  const users = await tx.organizationUser.findMany({
    where: { isDeveloperAccount: true, deletedAt: null, ...(phoneE164 && { phoneE164 }) },
    select: { id: true },
  });
  const userIds = users.map((user) => user.id);
  // Each pass waits for refreshes in progress, which may leave a new token for the next pass.
  let revoked: number;
  do {
    ({ count: revoked } = await tx.refreshToken.updateMany({
      where: { userId: { in: userIds }, revokedAt: null },
      data: { revokedAt: now },
    }));
  } while (revoked > 0);
  return userIds;
}

function notAvailable(): AuthError {
  return new AuthError('AUTH_ACCOUNT_NOT_AVAILABLE', 403, 'This account is not available');
}

/**
 * Rechecks everything at verify time and locks the rows, so a login cannot slip past an
 * admin who is switching the feature or the entry off at the same moment.
 */
export async function lockDeveloperEntryForLogin(
  tx: Tx,
  entryId: string | null,
  phoneE164: string,
): Promise<DeveloperOtpEntry> {
  if (!entryId || !isDeveloperOtpAvailable()) {
    throw notAvailable();
  }
  const settings = await tx.$queryRaw<Array<{ enabled: boolean }>>(
    Prisma.sql`SELECT enabled FROM developer_otp_settings WHERE singleton_key = ${SETTINGS_KEY} FOR SHARE`,
  );
  await tx.$queryRaw(
    Prisma.sql`SELECT id FROM developer_otp_entries WHERE id = ${entryId}::uuid FOR UPDATE`,
  );
  const entry = await tx.developerOtpEntry.findUnique({ where: { id: entryId } });
  if (!settings[0]?.enabled || !entry?.isActive || entry.phoneE164 !== phoneE164) {
    throw notAvailable();
  }
  return entry;
}

/**
 * Counts a wrong code and switches the entry off after too many. The caller consumes its own
 * challenge; touching others here could deadlock with an admin editing the entry.
 */
export async function recordDeveloperLoginFailure(
  tx: Tx,
  entry: DeveloperOtpEntry,
  now: Date,
  ipAddress: string | null,
): Promise<{ locked: boolean; revokedUserIds: string[] }> {
  const failedAttempts = entry.failedAttempts + 1;
  const locked = failedAttempts >= DEVELOPER_OTP_MAX_FAILED_ATTEMPTS;
  await tx.developerOtpEntry.update({
    where: { id: entry.id },
    data: { failedAttempts, ...(locked && { isActive: false, lockedAt: now }) },
  });
  await writeDeveloperOtpAudit(tx, { action: 'LOGIN_FAILED', entry, ipAddress });
  if (!locked) {
    return { locked, revokedUserIds: [] };
  }
  await writeDeveloperOtpAudit(tx, { action: 'ENTRY_LOCKED', entry, ipAddress });
  return { locked, revokedUserIds: await revokeDeveloperSessions(tx, now, entry.phoneE164) };
}

export async function recordDeveloperLoginSuccess(
  tx: Tx,
  entry: DeveloperOtpEntry,
  now: Date,
  ipAddress: string | null,
): Promise<void> {
  await tx.developerOtpEntry.update({
    where: { id: entry.id },
    data: { failedAttempts: 0, lastUsedAt: now },
  });
  await writeDeveloperOtpAudit(tx, { action: 'LOGIN_SUCCEEDED', entry, ipAddress });
}
