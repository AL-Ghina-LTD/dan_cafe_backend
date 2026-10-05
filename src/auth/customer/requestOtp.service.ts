import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';
import { OtpChallengePurpose } from '@prisma/client-organization';

import { AuthError } from '../errors';
import { generateOtpSixDigits } from '../otp/generate';
import { hashOtpCode } from '../otp/hash';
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
import { normalizePhoneToE164 } from '../phone/normalizePhone';
import { resolveDefaultPhoneRegion } from '../phone/phoneRegion';
import type { SmsProvider } from '../sms/SmsProvider';
import { SmsProviderUnavailableError } from '../sms/SmsProvider';
import { getSmsProviderForOtpRequest } from '../sms/smsProviderFactory';

export interface RequestCustomerOtpInput {
  organizationPrisma: OrganizationPrismaClient;
  organizationSlug: string;
  phoneRaw: unknown;
  ipAddress: string | null;
  userAgent: string | null;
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
  if (isOtpDevResponseEnabled()) {
    return;
  }
  const provider = process.env.SMS_PROVIDER?.trim().toLowerCase();
  if (!provider || provider === 'none') {
    throw new AuthError(
      'AUTH_SMS_UNAVAILABLE',
      503,
      'OTP delivery is temporarily unavailable',
    );
  }
  throw new AuthError(
    'AUTH_SMS_UNAVAILABLE',
    503,
    'OTP delivery is temporarily unavailable',
  );
}

async function enforceRateLimits(
  prisma: OrganizationPrismaClient,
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
  prisma: OrganizationPrismaClient,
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

export async function requestCustomerOtp(
  input: RequestCustomerOtpInput,
): Promise<RequestCustomerOtpResult> {
  const now = input.now ?? new Date();
  const prisma = input.organizationPrisma;

  if (typeof input.phoneRaw !== 'string' || !input.phoneRaw.trim()) {
    throw new AuthError('VALIDATION_ERROR', 400, 'phone is required');
  }

  const defaultRegion = resolveDefaultPhoneRegion(input.organizationSlug);
  const phoneE164 = normalizePhoneToE164(input.phoneRaw, defaultRegion);
  if (!phoneE164) {
    throw new AuthError(
      'AUTH_INVALID_PHONE',
      400,
      'Invalid phone number',
    );
  }

  assertOtpDeliveryConfigured();

  await enforceRateLimits(prisma, phoneE164, input.ipAddress, now);
  await supersedeActiveChallenges(prisma, phoneE164, now);

  const otpPlaintext = generateOtpSixDigits();
  const codeHash = hashOtpCode(otpPlaintext);
  const expiresAt = new Date(now.getTime() + getOtpTtlMs());

  const smsProvider = input.smsProvider ?? getSmsProviderForOtpRequest();

  const challenge = await prisma.otpChallenge.create({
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

  try {
    const sendResult = await smsProvider.sendOtp({
      phoneE164,
      organizationSlug: input.organizationSlug,
    });
    if (sendResult.providerMessageId) {
      await prisma.otpChallenge.update({
        where: { id: challenge.id },
        data: { providerMessageId: sendResult.providerMessageId },
      });
    }
  } catch (error) {
    await prisma.otpChallenge.update({
      where: { id: challenge.id },
      data: { consumedAt: now },
    });
    if (error instanceof SmsProviderUnavailableError) {
      throw new AuthError(
        'AUTH_SMS_UNAVAILABLE',
        503,
        'OTP delivery is temporarily unavailable',
      );
    }
    throw error;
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
