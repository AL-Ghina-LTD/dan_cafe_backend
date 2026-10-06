import { randomInt } from 'node:crypto';

/** Cryptographically secure 6-digit OTP (100000–999999). */
export function generateOtpSixDigits(): string {
  return String(randomInt(100_000, 1_000_000));
}
