import { getSelectedSmsProvider } from '../sms/smsConfig';

const SECOND = 1000;

export function getOtpTtlSeconds(): number {
  const raw = process.env.OTP_TTL_SECONDS;
  if (!raw) {
    return 300;
  }
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 300;
}

export function getOtpResendCooldownSeconds(): number {
  const raw = process.env.OTP_RESEND_COOLDOWN_SECONDS;
  if (!raw) {
    return 60;
  }
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 60;
}

export function getOtpPhoneHourlyLimit(): number {
  const raw = process.env.OTP_PHONE_HOURLY_LIMIT;
  if (!raw) {
    return 5;
  }
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 5;
}

export function getOtpIpHourlyLimit(): number {
  const raw = process.env.OTP_IP_HOURLY_LIMIT;
  if (!raw) {
    return 20;
  }
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 20;
}

export function getOtpMaxAttempts(): number {
  return 5;
}

export function getOtpTtlMs(): number {
  return getOtpTtlSeconds() * SECOND;
}

export function getOtpResendCooldownMs(): number {
  return getOtpResendCooldownSeconds() * SECOND;
}

export function getOtpHourlyWindowMs(): number {
  return 60 * 60 * SECOND;
}

/**
 * Dev-only: expose plaintext OTP in JSON when true and not production.
 * Selecting a real SMS provider always turns this off, so a code is never both sent and returned.
 */
export function isOtpDevResponseEnabled(): boolean {
  return (
    process.env.NODE_ENV !== 'production' &&
    process.env.OTP_DEV_MODE === 'true' &&
    getSelectedSmsProvider() === null
  );
}

export function getOtpPepper(): string {
  const pepper = process.env.OTP_PEPPER;
  if (!pepper || pepper.trim().length < 16) {
    throw new AuthConfigurationError(
      'OTP_PEPPER must be set (min 16 characters) for OTP operations',
    );
  }
  return pepper;
}

export class AuthConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AuthConfigurationError';
  }
}
