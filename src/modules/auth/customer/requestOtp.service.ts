import type {
  Prisma,
  PrismaClient as OrganizationPrismaClient,
} from '@prisma/client-organization';
import { OtpChallengePurpose, OtpDeliveryChannel } from '@prisma/client-organization';

import { isDeveloperPhoneEnabled } from '../../developerOtp/developerOtpAccess';
import { AuthError } from '../errors';
import { generateOtpSixDigits } from '../otp/generate';
import { hashOtpCode } from '../otp/hash';
import { DEFAULT_OTP_LOCALE, type OtpLocale } from '../otp/otpLocale';
import {
  getOtpHourlyWindowMs,
  getOtpMaxAttempts,
  getOtpPhoneHourlyLimit,
  getOtpIpHourlyLimit,
  getOtpResendCooldownMs,
  getOtpTtlMs,
  getOtpTtlSeconds,
  getOtpResendCooldownSeconds,
} from '../otp/config';
import { normalizeCustomerPhone, normalizeDeveloperPhone } from '../phone/customerPhone';
import { lockPhone } from '../phone/lockPhone';
import { resolveDefaultPhoneRegion } from '../phone/phoneRegion';
import type { SendOtpResult, SmsProvider } from '../sms/SmsProvider';
import { SmsProviderUnavailableError } from '../sms/SmsProvider';
import { getSmsProviderForOtpRequest, isSmsDeliveryConfigured } from '../sms/smsProviderFactory';

export interface RequestCustomerOtpInput {
  organizationPrisma: OrganizationPrismaClient;
  organizationSlug: string;
  phoneRaw: unknown;
  ipAddress: string | null;
  userAgent: string | null;
  /** SMS language; defaults to Arabic. */
  locale?: OtpLocale;
  smsProvider?: SmsProvider;
  now?: Date;
}

export interface RequestCustomerOtpResult {
  challengeId: string;
  expiresIn: number;
  retryAfter: number;
}

const CUSTOMER_OTP_PURPOSE = OtpChallengePurpose.LOGIN;

function assertOtpDeliveryConfigured(): void {
  if (isSmsDeliveryConfigured()) {
    return;
  }
  console.error(
    JSON.stringify({ action: 'otp_sms_failed', reason: 'NOT_CONFIGURED' }),
  );
  throw new AuthError(
    'AUTH_SMS_UNAVAILABLE',
    503,
    'OTP delivery is temporarily unavailable',
  );
}

/**
 * Listed developer numbers never receive an SMS: they either use their entry or are refused.
 * Returns the entry id, or null for a normal customer number.
 */
async function resolveDeveloperEntryId(
  tx: Prisma.TransactionClient,
  phoneE164: string,
  canReceiveSms: boolean,
): Promise<string | null> {
  const invalidPhone = () => new AuthError('AUTH_INVALID_PHONE', 400, 'Invalid phone number');
  const entry = await tx.developerOtpEntry.findUnique({
    where: { phoneE164 },
    select: { id: true },
  });
  if (!entry) {
    if (!canReceiveSms) {
      throw invalidPhone();
    }
    return null;
  }

  const realAccount = await tx.organizationUser.findFirst({
    where: { phoneE164, isDeveloperAccount: false },
    select: { id: true },
  });
  if (realAccount || !(await isDeveloperPhoneEnabled(tx, phoneE164))) {
    throw canReceiveSms
      ? new AuthError('AUTH_ACCOUNT_NOT_AVAILABLE', 403, 'This account is not available')
      : invalidPhone();
  }
  return entry.id;
}

async function enforceRateLimits(
  prisma: Prisma.TransactionClient,
  phoneE164: string,
  ipAddress: string | null,
  now: Date,
): Promise<void> {
  const cooldownMs = getOtpResendCooldownMs();
  const hourlyWindowMs = getOtpHourlyWindowMs();
  const windowStart = new Date(now.getTime() - hourlyWindowMs);

  const latest = await prisma.otpChallenge.findFirst({
    where: {
      phoneE164,
      purpose: CUSTOMER_OTP_PURPOSE,
    },
    orderBy: { createdAt: 'desc' },
    select: { createdAt: true },
  });

  if (latest) {
    const elapsedMs = now.getTime() - latest.createdAt.getTime();
    if (elapsedMs < cooldownMs) {
      const retryAfter = Math.ceil((cooldownMs - elapsedMs) / 1000);
      throw new AuthError(
        'AUTH_OTP_RESEND_TOO_SOON',
        429,
        'Please wait before requesting another OTP',
        { retryAfter },
      );
    }
  }

  const phoneCount = await prisma.otpChallenge.count({
    where: {
      phoneE164,
      purpose: CUSTOMER_OTP_PURPOSE,
      createdAt: { gte: windowStart },
    },
  });
  if (phoneCount >= getOtpPhoneHourlyLimit()) {
    throw new AuthError(
      'AUTH_OTP_RATE_LIMITED',
      429,
      'Too many OTP requests for this phone number. Try again later.',
    );
  }

  if (ipAddress) {
    const ipCount = await prisma.otpChallenge.count({
      where: {
        ipAddress,
        purpose: CUSTOMER_OTP_PURPOSE,
        createdAt: { gte: windowStart },
      },
    });
    if (ipCount >= getOtpIpHourlyLimit()) {
      throw new AuthError(
        'AUTH_OTP_RATE_LIMITED',
        429,
        'Too many OTP requests from this network. Try again later.',
      );
    }
  }
}

async function supersedeActiveChallenges(
  prisma: Prisma.TransactionClient,
  phoneE164: string,
  now: Date,
): Promise<void> {
  await prisma.otpChallenge.updateMany({
    where: {
      phoneE164,
      purpose: CUSTOMER_OTP_PURPOSE,
      consumedAt: null,
      expiresAt: { gt: now },
    },
    data: { consumedAt: now },
  });
}

/** The SMS is already sent, so a failure here must not invalidate the customer's code. */
async function saveProviderMessageId(
  prisma: OrganizationPrismaClient,
  challengeId: string,
  providerMessageId: string,
): Promise<void> {
  console.log(
    JSON.stringify({ action: 'otp_sms_accepted', challengeId, providerMessageId }),
  );
  try {
    await prisma.otpChallenge.update({
      where: { id: challengeId },
      data: { providerMessageId },
    });
  } catch {
    console.error(
      JSON.stringify({ action: 'otp_sms_message_id_not_saved', challengeId }),
    );
  }
}

export async function requestCustomerOtp(
  input: RequestCustomerOtpInput,
): Promise<RequestCustomerOtpResult> {
  const now = input.now ?? new Date();
  const prisma = input.organizationPrisma;

  if (typeof input.phoneRaw !== 'string' || !input.phoneRaw.trim()) {
    throw new AuthError('VALIDATION_ERROR', 400, 'phone is required');
  }

  const defaultRegion = resolveDefaultPhoneRegion(input.organizationSlug);
  const customerPhone = normalizeCustomerPhone(input.phoneRaw, defaultRegion);
  const phoneE164 = customerPhone ?? normalizeDeveloperPhone(input.phoneRaw, defaultRegion);
  if (!phoneE164) {
    throw new AuthError(
      'AUTH_INVALID_PHONE',
      400,
      'Invalid phone number',
    );
  }

  const otpPlaintext = generateOtpSixDigits();
  const codeHash = hashOtpCode(otpPlaintext);
  const expiresAt = new Date(now.getTime() + getOtpTtlMs());

  // Commit the challenge before sending, so the lock is never held during the SMS call.
  const challenge = await prisma.$transaction(async (tx) => {
    await lockPhone(tx, phoneE164);
    const developerEntryId = await resolveDeveloperEntryId(tx, phoneE164, customerPhone !== null);
    if (!developerEntryId) {
      assertOtpDeliveryConfigured();
    }
    await enforceRateLimits(tx, phoneE164, input.ipAddress, now);
    await supersedeActiveChallenges(tx, phoneE164, now);
    return tx.otpChallenge.create({
      data: {
        phoneE164,
        purpose: CUSTOMER_OTP_PURPOSE,
        // A developer challenge is checked against its entry, so this code is never used or sent.
        codeHash,
        expiresAt,
        ...(developerEntryId && {
          deliveryChannel: OtpDeliveryChannel.DEVELOPER,
          developerEntryId,
        }),
        maxAttempts: getOtpMaxAttempts(),
        ipAddress: input.ipAddress ?? undefined,
        userAgent: input.userAgent ?? undefined,
      },
      select: { id: true, developerEntryId: true },
    });
  });

  const result: RequestCustomerOtpResult = {
    challengeId: challenge.id,
    expiresIn: getOtpTtlSeconds(),
    retryAfter: getOtpResendCooldownSeconds(),
  };
  if (challenge.developerEntryId) {
    return result;
  }

  const smsProvider = input.smsProvider ?? getSmsProviderForOtpRequest();
  let sendResult: SendOtpResult;
  try {
    sendResult = await smsProvider.sendOtp({
      phoneE164,
      otpCode: otpPlaintext,
      organizationSlug: input.organizationSlug,
      locale: input.locale ?? DEFAULT_OTP_LOCALE,
    });
  } catch (error) {
    await prisma.otpChallenge.update({
      where: { id: challenge.id },
      data: { consumedAt: now },
    });
    if (error instanceof SmsProviderUnavailableError) {
      console.error(
        JSON.stringify({
          action: 'otp_sms_failed',
          challengeId: challenge.id,
          ...error.details,
        }),
      );
      throw new AuthError(
        'AUTH_SMS_UNAVAILABLE',
        503,
        'OTP delivery is temporarily unavailable',
      );
    }
    throw error;
  }

  if (sendResult.providerMessageId) {
    await saveProviderMessageId(prisma, challenge.id, sendResult.providerMessageId);
  }

  return result;
}
