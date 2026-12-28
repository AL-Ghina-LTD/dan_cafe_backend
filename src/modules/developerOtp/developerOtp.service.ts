import { randomUUID } from 'node:crypto';

import {
  OrganizationUserStatus,
  Prisma,
  type DeveloperOtpEntry,
  type PrismaClient as OrganizationPrismaClient,
} from '@prisma/client-organization';
import { parsePhoneNumberFromString } from 'libphonenumber-js';

import { AuthError } from '../auth/errors';
import { normalizeDeveloperPhone } from '../auth/phone/customerPhone';
import { lockPhone } from '../auth/phone/lockPhone';
import { isDeveloperOtpAvailable } from './config';
import {
  cancelDeveloperChallenges,
  revokeDeveloperSessions,
  writeDeveloperOtpAudit,
} from './developerOtpAccess';
import { hashDeveloperOtp, isWeakDeveloperOtp } from './developerOtpCode';
import { disconnectDeveloperSockets } from './disconnectDeveloperSockets';

type Tx = Prisma.TransactionClient;

export interface DeveloperOtpAdminContext {
  organizationPrisma: OrganizationPrismaClient;
  organizationId: string;
  actorUserId: string;
  ipAddress: string | null;
}

export interface DeveloperOtpSettingsPublic {
  /** False when this server's DEVELOPER_OTP_ENABLED flag is off; no login is possible then. */
  available: boolean;
  enabled: boolean;
}

/** The OTP and its hash are deliberately absent from every response. */
export interface DeveloperOtpEntryPublic {
  id: string;
  phone: string;
  country: string | null;
  label: string;
  isActive: boolean;
  lockedAt: string | null;
  lastUsedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

function toPublic(entry: DeveloperOtpEntry): DeveloperOtpEntryPublic {
  return {
    id: entry.id,
    phone: entry.phoneE164,
    country: parsePhoneNumberFromString(entry.phoneE164)?.country ?? null,
    label: entry.label,
    isActive: entry.isActive,
    lockedAt: entry.lockedAt?.toISOString() ?? null,
    lastUsedAt: entry.lastUsedAt?.toISOString() ?? null,
    createdAt: entry.createdAt.toISOString(),
    updatedAt: entry.updatedAt.toISOString(),
  };
}

function parsePhone(raw: string): string {
  const phone = normalizeDeveloperPhone(raw);
  if (!phone) {
    throw new AuthError(
      'AUTH_INVALID_PHONE',
      400,
      'Enter a valid Saudi (+966) or Pakistani (+92) mobile number',
    );
  }
  return phone;
}

function assertStrongOtp(otp: string, phoneE164: string): void {
  if (isWeakDeveloperOtp(otp, phoneE164)) {
    throw new AuthError(
      'VALIDATION_ERROR',
      400,
      'This code is too easy to guess. Choose a less predictable one',
    );
  }
}

/** Any existing account, including a closed one or staff, blocks the number. */
async function assertPhoneHasNoAccount(tx: Tx, phoneE164: string): Promise<void> {
  const user = await tx.organizationUser.findFirst({ where: { phoneE164 }, select: { id: true } });
  if (user) {
    throw new AuthError(
      'DEVELOPER_PHONE_IN_USE',
      409,
      'This number belongs to an existing account and cannot be used for Developer OTP',
    );
  }
}

/**
 * Closes the developer account and frees its number, so the number's real owner can later
 * register a clean account by SMS. Never touches an account that is not a developer account.
 */
async function closeDeveloperAccount(tx: Tx, phoneE164: string, now: Date): Promise<string[]> {
  const userIds = await revokeDeveloperSessions(tx, now, phoneE164);
  await tx.organizationUser.updateMany({
    where: { id: { in: userIds }, isDeveloperAccount: true },
    data: { status: OrganizationUserStatus.DISABLED, deletedAt: now, phoneE164: null },
  });
  return userIds;
}

function rethrowDuplicate(error: unknown): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
    throw new AuthError('DEVELOPER_ENTRY_EXISTS', 409, 'This number is already in the list');
  }
  throw error;
}

/** Locks phone first, then challenges, then the entry: the same order as a login. */
async function withLockedEntry<T>(
  context: DeveloperOtpAdminContext,
  id: string,
  extraPhone: string | undefined,
  run: (tx: Tx, entry: DeveloperOtpEntry, now: Date) => Promise<{ result: T; revoked: string[] }>,
): Promise<T> {
  const { result, revoked } = await context.organizationPrisma
    .$transaction(async (tx) => {
      const current = await tx.developerOtpEntry.findUnique({ where: { id } });
      const phones = [current?.phoneE164, extraPhone].filter((p): p is string => Boolean(p)).sort();
      for (const phone of new Set(phones)) {
        await lockPhone(tx, phone);
      }
      const entry = await tx.developerOtpEntry.findUnique({ where: { id } });
      if (!entry || entry.phoneE164 !== current?.phoneE164) {
        throw new AuthError('DEVELOPER_ENTRY_NOT_FOUND', 404, 'Developer number not found');
      }
      return run(tx, entry, new Date());
    })
    .catch(rethrowDuplicate);
  disconnectDeveloperSockets(context.organizationId, revoked);
  return result;
}

export async function getDeveloperOtpSettings(
  organizationPrisma: OrganizationPrismaClient,
): Promise<DeveloperOtpSettingsPublic> {
  const row = await organizationPrisma.developerOtpSettings.findUnique({
    where: { singletonKey: 'default' },
  });
  return { available: isDeveloperOtpAvailable(), enabled: row?.enabled ?? false };
}

export async function setDeveloperOtpEnabled(
  context: DeveloperOtpAdminContext,
  enabled: boolean,
): Promise<DeveloperOtpSettingsPublic> {
  if (enabled && !isDeveloperOtpAvailable()) {
    throw new AuthError(
      'DEVELOPER_OTP_NOT_AVAILABLE',
      409,
      'Developer OTP is not allowed on this server. Set DEVELOPER_OTP_ENABLED=true first',
    );
  }
  const now = new Date();
  const revoked = await context.organizationPrisma.$transaction(async (tx) => {
    await cancelDeveloperChallenges(tx, now);
    await tx.developerOtpSettings.upsert({
      where: { singletonKey: 'default' },
      create: { enabled, updatedByUserId: context.actorUserId },
      update: { enabled, updatedByUserId: context.actorUserId },
    });
    await writeDeveloperOtpAudit(tx, {
      action: enabled ? 'FEATURE_ENABLED' : 'FEATURE_DISABLED',
      actorUserId: context.actorUserId,
      ipAddress: context.ipAddress,
    });
    // Also when switching on, so a session from before the switch-off cannot come back.
    return revokeDeveloperSessions(tx, now);
  });
  disconnectDeveloperSockets(context.organizationId, revoked);
  return { available: isDeveloperOtpAvailable(), enabled };
}

export async function listDeveloperOtpEntries(
  organizationPrisma: OrganizationPrismaClient,
): Promise<{ entries: DeveloperOtpEntryPublic[] }> {
  const rows = await organizationPrisma.developerOtpEntry.findMany({
    orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
  });
  return { entries: rows.map(toPublic) };
}

export async function createDeveloperOtpEntry(
  context: DeveloperOtpAdminContext,
  input: { phone: string; label: string; otp: string },
): Promise<DeveloperOtpEntryPublic> {
  const phoneE164 = parsePhone(input.phone);
  assertStrongOtp(input.otp, phoneE164);
  const id = randomUUID();
  const entry = await context.organizationPrisma
    .$transaction(async (tx) => {
      await lockPhone(tx, phoneE164);
      const existing = await tx.developerOtpEntry.findUnique({ where: { phoneE164 } });
      if (existing) {
        throw new AuthError('DEVELOPER_ENTRY_EXISTS', 409, 'This number is already in the list');
      }
      // Cancel first: this waits for a sign-up in progress, whose account is then seen below.
      await cancelDeveloperChallenges(tx, new Date(), [phoneE164]);
      await assertPhoneHasNoAccount(tx, phoneE164);
      const created = await tx.developerOtpEntry.create({
        data: {
          id,
          phoneE164,
          label: input.label,
          otpHash: hashDeveloperOtp(id, input.otp),
          createdByUserId: context.actorUserId,
          updatedByUserId: context.actorUserId,
        },
      });
      await writeDeveloperOtpAudit(tx, {
        action: 'ENTRY_CREATED',
        entry: created,
        actorUserId: context.actorUserId,
        ipAddress: context.ipAddress,
      });
      return created;
    })
    .catch(rethrowDuplicate);
  return toPublic(entry);
}

export async function updateDeveloperOtpEntry(
  context: DeveloperOtpAdminContext,
  id: string,
  input: { phone?: string; label?: string; isActive?: boolean },
): Promise<DeveloperOtpEntryPublic> {
  const nextPhone = input.phone === undefined ? undefined : parsePhone(input.phone);
  return withLockedEntry(context, id, nextPhone, async (tx, entry, now) => {
    const phoneE164 = nextPhone ?? entry.phoneE164;
    const phoneChanged = phoneE164 !== entry.phoneE164;
    const isActive = input.isActive ?? entry.isActive;
    const activeChanged = isActive !== entry.isActive;

    if (phoneChanged || activeChanged) {
      await cancelDeveloperChallenges(tx, now, [...new Set([entry.phoneE164, phoneE164])]);
    }
    if (phoneChanged) {
      await assertPhoneHasNoAccount(tx, phoneE164);
    }
    const updated = await tx.developerOtpEntry.update({
      where: { id },
      data: {
        phoneE164,
        label: input.label ?? entry.label,
        // Written only on a real change, so a label edit cannot undo a lockout happening now.
        ...(activeChanged && { isActive, lockedAt: null }),
        ...(activeChanged && isActive && { failedAttempts: 0 }),
        updatedByUserId: context.actorUserId,
      },
    });
    const revoked = phoneChanged
      ? await closeDeveloperAccount(tx, entry.phoneE164, now)
      : activeChanged
        ? await revokeDeveloperSessions(tx, now, phoneE164)
        : [];

    const audit = { actorUserId: context.actorUserId, ipAddress: context.ipAddress };
    if (phoneChanged || updated.label !== entry.label) {
      await writeDeveloperOtpAudit(tx, { action: 'ENTRY_UPDATED', entry: updated, ...audit });
    }
    if (activeChanged) {
      const action = isActive ? 'ENTRY_ENABLED' : 'ENTRY_DISABLED';
      await writeDeveloperOtpAudit(tx, { action, entry: updated, ...audit });
    }
    return { result: toPublic(updated), revoked };
  });
}

export async function changeDeveloperOtp(
  context: DeveloperOtpAdminContext,
  id: string,
  otp: string,
): Promise<DeveloperOtpEntryPublic> {
  return withLockedEntry(context, id, undefined, async (tx, entry, now) => {
    assertStrongOtp(otp, entry.phoneE164);
    await cancelDeveloperChallenges(tx, now, [entry.phoneE164]);
    const updated = await tx.developerOtpEntry.update({
      where: { id },
      data: {
        otpHash: hashDeveloperOtp(id, otp),
        failedAttempts: 0,
        updatedByUserId: context.actorUserId,
      },
    });
    const revoked = await revokeDeveloperSessions(tx, now, entry.phoneE164);
    await writeDeveloperOtpAudit(tx, {
      action: 'OTP_CHANGED',
      entry: updated,
      actorUserId: context.actorUserId,
      ipAddress: context.ipAddress,
    });
    return { result: toPublic(updated), revoked };
  });
}

export async function deleteDeveloperOtpEntry(
  context: DeveloperOtpAdminContext,
  id: string,
): Promise<{ deleted: true }> {
  return withLockedEntry(context, id, undefined, async (tx, entry, now) => {
    await cancelDeveloperChallenges(tx, now, [entry.phoneE164]);
    await tx.developerOtpEntry.delete({ where: { id } });
    const revoked = await closeDeveloperAccount(tx, entry.phoneE164, now);
    await writeDeveloperOtpAudit(tx, {
      action: 'ENTRY_DELETED',
      entry,
      actorUserId: context.actorUserId,
      ipAddress: context.ipAddress,
    });
    return { result: { deleted: true as const }, revoked };
  });
}

export async function listDeveloperOtpAudits(
  organizationPrisma: OrganizationPrismaClient,
  { page, limit }: { page: number; limit: number },
) {
  const [total, rows] = await Promise.all([
    organizationPrisma.developerOtpAudit.count(),
    organizationPrisma.developerOtpAudit.findMany({
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: (page - 1) * limit,
      take: limit,
      include: { actor: { select: { fullName: true, email: true } } },
    }),
  ]);
  return {
    page,
    limit,
    total,
    items: rows.map((row) => ({
      id: row.id,
      action: row.action,
      phoneMasked: row.phoneMasked,
      label: row.label,
      ipAddress: row.ipAddress,
      actorName: row.actor ? row.actor.fullName || row.actor.email : null,
      createdAt: row.createdAt.toISOString(),
    })),
  };
}
