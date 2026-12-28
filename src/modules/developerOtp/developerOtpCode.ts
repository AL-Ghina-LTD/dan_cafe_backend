import { hashOtpCode, verifyOtpCode } from '../auth/otp/hash';

/** Bound to the entry, so equal codes never share a hash and a hash cannot be moved. */
const scoped = (entryId: string, otp: string): string => `developer-otp:${entryId}:${otp}`;

export function hashDeveloperOtp(entryId: string, otp: string): string {
  return hashOtpCode(scoped(entryId, otp));
}

export function verifyDeveloperOtp(entryId: string, otp: string, otpHash: string): boolean {
  return verifyOtpCode(scoped(entryId, otp), otpHash);
}

/** Repeated blocks (111111, 121212, 123123), runs (123456, 987654), or the end of the phone. */
export function isWeakDeveloperOtp(otp: string, phoneE164: string): boolean {
  if (/^(\d{1,3})\1+$/.test(otp)) {
    return true;
  }
  const steps = [...otp].slice(1).map((digit, i) => (Number(digit) - Number(otp[i]) + 10) % 10);
  return (
    steps.every((step) => step === 1) || steps.every((step) => step === 9) || phoneE164.endsWith(otp)
  );
}
