import type {
  Prisma,
  PrismaClient as OrganizationPrismaClient,
} from '@prisma/client-organization';
import { OtpChallengePurpose } from '@prisma/client-organization';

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
  isOtpDevResponseEnabled,
} from '../otp/config';
import { normalizeCustomerPhone } from '../phone/customerPhone';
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
  devOtp?: string;
}

const CUSTOMER_OTP_PURPOSE = OtpChallengePurpose.LOGIN;

/** When devOtp is off, OTP must be deliverable via SMS (production or dev). */
function assertOtpDeliveryConfigured(): void {
  if (isOtpDevResponseEnabled() || isSmsDeliveryConfigured()) {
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

/** Serialize OTP requests per phone so parallel calls cannot send duplicate SMS. */
async function lockPhoneForOtpRequest(
  tx: Prisma.TransactionClient,
  phoneE164: string,
): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`otp:${phoneE164}`}, 0))`;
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
  const phoneE164 = normalizeCustomerPhone(input.phoneRaw, defaultRegion);
  if (!phoneE164) {
    throw new AuthError(
      'AUTH_INVALID_PHONE',
      400,
      'Invalid phone number',
    );
  }

  assertOtpDeliveryConfigured();

  const otpPlaintext = generateOtpSixDigits();
  const codeHash = hashOtpCode(otpPlaintext);
  const expiresAt = new Date(now.getTime() + getOtpTtlMs());

  const smsProvider = input.smsProvider ?? getSmsProviderForOtpRequest();

  // Commit the challenge before sending, so the lock is never held during the SMS call.
  const challenge = await prisma.$transaction(async (tx) => {
    await lockPhoneForOtpRequest(tx, phoneE164);
    await enforceRateLimits(tx, phoneE164, input.ipAddress, now);
    await supersedeActiveChallenges(tx, phoneE164, now);
    return tx.otpChallenge.create({
      data: {
        phoneE164,
        purpose: CUSTOMER_OTP_PURPOSE,
        codeHash,
        expiresAt,
        maxAttempts: getOtpMaxAttempts(),
        ipAddress: input.ipAddress ?? undefined,
        userAgent: input.userAgent ?? undefined,
      },
      select: { id: true },
    });
  });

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

  const result: RequestCustomerOtpResult = {
    challengeId: challenge.id,
    expiresIn: getOtpTtlSeconds(),
    retryAfter: getOtpResendCooldownSeconds(),
  };

  if (isOtpDevResponseEnabled()) {
    result.devOtp = otpPlaintext;
  }

  return result;
}
